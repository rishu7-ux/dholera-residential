import { createHash } from 'node:crypto';
import type { InternalMetaLead } from './meta-lead-input';
import type { MetaConsentEvidence } from './meta-consent';

const idPattern = /^\d{1,40}$/;
const fieldPattern = /^[^\u0000-\u001f]{1,1000}$/;
const policyUrl = 'https://omanaprojects.com/privacy-policy';
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export type FormQuestion = {
  key: string;
  label: string;
  type: string;
  options: { key: string; value: string }[];
};
export type FormSnapshot = {
  pageId: string;
  formId: string;
  name: string;
  status: string;
  privacyPolicyUrl: string;
  otp: string;
  questions: FormQuestion[];
  fingerprint: string;
};
export type FormRoute = { mode: 'balanced-offices'; officeIds: string[] } | { mode: 'office'; officeId: string };
export type FormFieldMapping = {
  name: string;
  phone: string;
  email?: string;
  budget?: string;
  visit?: string;
  purchase?: string;
  consent: string;
  affirmative: string;
  negative: string;
};
export type ApprovedFormPolicy = {
  formId: string;
  pageId: string;
  fingerprint: string;
  privacyPolicyUrl: string;
  noticeSha256: string;
  disclosureVersion: string;
  mapping: FormFieldMapping;
  route: FormRoute;
  activatedAt: string;
  status: 'approved' | 'auto-approved';
  revision: number;
};
export type ApprovedTemplate = {
  pageId: string;
  fingerprint: string;
  noticeSha256: string;
  disclosureVersion: string;
  mapping: FormFieldMapping;
  route: FormRoute;
  approvedBy: string;
  approvedAt: string;
};

const plain = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid Meta form metadata');
  return value as Record<string, unknown>;
};
const bounded = (value: unknown, max: number): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f]/.test(value)) throw Error('Invalid Meta form metadata');
  return value.trim();
};

/** Form-ID-independent fingerprint; names and question order do not affect compatibility. */
export function normalizeFormMetadata(raw: unknown, pageId: string): FormSnapshot {
  if (!idPattern.test(pageId)) throw Error('Invalid authorized Page ID');
  const data = plain(raw), formId = bounded(data.id, 40);
  if (!idPattern.test(formId)) throw Error('Invalid Meta form ID');
  if (data.page_id !== undefined && data.page_id !== pageId) throw Error('Meta form belongs to another Page');
  const name = bounded(data.name, 180), status = bounded(data.status, 30);
  // Older forms can have an empty Privacy Policy URL. Keep them visible in the
  // registry as unapproved; policy validation still requires the exact URL.
  const privacyPolicyUrl = data.privacy_policy_url == null ||
    (typeof data.privacy_policy_url === 'string' && !data.privacy_policy_url.trim())
    ? '' : bounded(data.privacy_policy_url, 500);
  // Graph omits this field for forms without an OTP policy. Preserve those
  // forms for Super Admin review, but never infer that OTP is enabled.
  const otp = data.phone_otp_verification_type == null ? 'UNKNOWN' : bounded(data.phone_otp_verification_type, 40);
  if (!Array.isArray(data.questions) || !data.questions.length || data.questions.length > 60) throw Error('Invalid Meta questions');
  const seen = new Set<string>();
  const questions = data.questions.map(value => {
    const question = plain(value), key = bounded(question.key, 1000);
    if (!fieldPattern.test(key) || seen.has(key)) throw Error('Duplicate or invalid Meta question');
    seen.add(key);
    const label = bounded(question.label, 2000), type = bounded(question.type, 80);
    if (question.options !== undefined && (!Array.isArray(question.options) || question.options.length > 40)) throw Error('Invalid Meta options');
    const optionKeys = new Set<string>();
    const options = ((question.options || []) as unknown[]).map(optionValue => {
      const option = plain(optionValue), optionKey = bounded(option.key, 180);
      if (optionKeys.has(optionKey)) throw Error('Duplicate Meta option');
      optionKeys.add(optionKey);
      return { key: optionKey, value: bounded(option.value, 500) };
    });
    return { key, label, type, options };
  }).sort((a, b) => a.key.localeCompare(b.key));
  const fingerprint = sha256(JSON.stringify({ privacyPolicyUrl, otp, questions }));
  return { pageId, formId, name, status, privacyPolicyUrl, otp, questions, fingerprint };
}

/** Auto-adoption is allowed only for an exact prior Super Admin-reviewed form template. */
export function compatiblePolicy(snapshot: FormSnapshot, template: ApprovedTemplate, now: Date): ApprovedFormPolicy | null {
  if (snapshot.pageId !== template.pageId || snapshot.status !== 'ACTIVE' || snapshot.otp !== 'OTP_REQUIRED' ||
      snapshot.privacyPolicyUrl !== policyUrl || snapshot.fingerprint !== template.fingerprint ||
      !Number.isFinite(Date.parse(template.approvedAt)) || Date.parse(template.approvedAt) > now.getTime() ||
      !/^[a-f\d]{64}$/.test(template.noticeSha256)) return null;
  try { validateMapping(snapshot, template.mapping, template.noticeSha256); validateRoute(template.route); }
  catch { return null; }
  return { formId: snapshot.formId, pageId: snapshot.pageId, fingerprint: snapshot.fingerprint,
    privacyPolicyUrl: snapshot.privacyPolicyUrl, noticeSha256: template.noticeSha256,
    disclosureVersion: template.disclosureVersion, mapping: template.mapping, route: template.route,
    // A signed webhook can arrive before discovery finishes. The template's
    // prior approval is the admission floor; the inbox separately requires a
    // fresh webhook after the integration activation boundary.
    activatedAt: template.approvedAt, status: 'auto-approved', revision: 1 };
}

export function validateRoute(route: FormRoute): void {
  if (route.mode === 'balanced-offices') {
    if (!Array.isArray(route.officeIds) || route.officeIds.length < 2 || route.officeIds.length > 10 ||
        new Set(route.officeIds).size !== route.officeIds.length ||
        route.officeIds.some(id => !/^[a-f\d]{24}$/i.test(id))) throw Error('Meta balanced route requires reviewed database office IDs');
    return;
  }
  if (route.mode !== 'office' || !/^[a-f\d]{24}$/i.test(route.officeId)) throw Error('Meta office route requires a database office ID');
}

export function validateMapping(snapshot: FormSnapshot, mapping: FormFieldMapping, noticeHash: string): void {
  if (snapshot.otp !== 'OTP_REQUIRED' || snapshot.privacyPolicyUrl !== policyUrl) throw Error('Meta OTP or Privacy Policy unavailable');
  const byKey = new Map(snapshot.questions.map(question => [question.key, question]));
  const name = byKey.get(mapping.name), phone = byKey.get(mapping.phone), consent = byKey.get(mapping.consent);
  const yes = consent?.options.find(option => option.key === mapping.affirmative);
  const no = consent?.options.find(option => option.key === mapping.negative);
  if (!name || name.type !== 'FULL_NAME' || !phone || !['PHONE', 'PHONE_OTP'].includes(phone.type) ||
      !consent || consent.type !== 'CUSTOM' || sha256(consent.label) !== noticeHash ||
      consent.options.length !== 2 || !consent.options.some(option => option.key === mapping.affirmative) ||
      !consent.options.some(option => option.key === mapping.negative) || mapping.affirmative === mapping.negative ||
      !yes || !no || !/^yes\b/i.test(yes.key.replace(/[_,-]/g, ' ')) ||
      !/^no\b/i.test(no.key.replace(/[_,-]/g, ' '))) throw Error('Meta contact policy requires review');
  for (const key of [mapping.email, mapping.budget, mapping.visit, mapping.purchase].filter((key): key is string => Boolean(key))) {
    if (!byKey.has(key)) throw Error('Meta field mapping requires review');
  }
  if (mapping.email && byKey.get(mapping.email)?.type !== 'EMAIL') throw Error('Meta email mapping requires review');
  for (const key of [mapping.budget, mapping.visit, mapping.purchase].filter((key): key is string => Boolean(key))) {
    if (byKey.get(key)?.type !== 'CUSTOM' || !byKey.get(key)?.options.length) throw Error('Meta answer mapping requires review');
  }
}

/** Exact field keys and option keys are required; unknown answer values never become CRM data. */
export function mapApprovedFormLead(raw: unknown, snapshot: FormSnapshot, policy: ApprovedFormPolicy): InternalMetaLead {
  const lead = plain(raw), id = bounded(lead.id, 40), formId = bounded(lead.form_id, 40);
  const createdAt = bounded(lead.created_time, 80);
  if (!idPattern.test(id) || formId !== snapshot.formId || formId !== policy.formId || snapshot.pageId !== policy.pageId ||
      snapshot.fingerprint !== policy.fingerprint || snapshot.otp !== 'OTP_REQUIRED' || snapshot.privacyPolicyUrl !== policy.privacyPolicyUrl ||
      !['approved', 'auto-approved'].includes(policy.status) || !Number.isFinite(Date.parse(createdAt)) ||
      Date.parse(createdAt) < Date.parse(policy.activatedAt)) throw Error('Meta form policy not active for lead');
  validateMapping(snapshot, policy.mapping, policy.noticeSha256);
  validateRoute(policy.route);
  if (!Array.isArray(lead.field_data) || lead.field_data.length > 60) throw Error('Meta answer data invalid');
  const values = new Map<string, string>();
  for (const item of lead.field_data) {
    const row = plain(item), key = bounded(row.name, 1000);
    if (values.has(key) || !Array.isArray(row.values) || row.values.length !== 1 || typeof row.values[0] !== 'string' || row.values[0].length > 1000) throw Error('Meta answer data invalid');
    values.set(key, row.values[0].trim());
  }
  const map = policy.mapping;
  if (values.get(map.consent) !== map.affirmative) throw Error('Affirmative Meta contact consent missing');
  const answer = (key?: string) => {
    if (!key) return undefined;
    const rawValue = values.get(key);
    if (!rawValue) throw Error('Required Meta answer missing');
    const option = snapshot.questions.find(question => question.key === key)?.options.find(item => item.key === rawValue);
    if (!option) throw Error('Unapproved Meta answer value');
    return option.value;
  };
  const evidence: MetaConsentEvidence = { version: 1, formId, disclosureVersion: policy.disclosureVersion,
    privacyPolicyUrl: policy.privacyPolicyUrl, basis: 'exported-contact-question', responses: [],
    question: { fieldKey: map.consent, answer: map.affirmative, affirmativeAnswer: map.affirmative, disclosureSha256: policy.noticeSha256 },
    retrievedAt: new Date().toISOString(), providerCreatedAt: createdAt };
  const optional = (key?: string) => key ? values.get(key) || undefined : undefined;
  const topId = (key: string) => typeof lead[key] === 'string' && idPattern.test(lead[key]) ? lead[key] as string : undefined;
  const topName = (key: string) => typeof lead[key] === 'string' && lead[key].length <= 180 ? lead[key].trim() as string : undefined;
  return { externalLeadId: id, formId, name: values.get(map.name) || '', phone: values.get(map.phone) || '',
    email: optional(map.email), plotBudget: answer(map.budget), visitPreference: answer(map.visit), purchaseTiming: answer(map.purchase),
    consent: true, consentEvidence: evidence, providerCreatedAt: createdAt,
    campaignId: topId('campaign_id'), campaignName: topName('campaign_name'), adId: topId('ad_id'), adSetId: topId('adset_id'),
    adName: topName('ad_name'), adSetName: topName('adset_name'), formName: snapshot.name,
    formPolicyRoute: policy.route };
}
