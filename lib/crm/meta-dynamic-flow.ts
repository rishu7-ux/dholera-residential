import { createHmac } from 'node:crypto';
import type mongoose from 'mongoose';
import { resolveNoidaStagingMongoUri } from '../noida-staging-runtime';
import { discoverOneForm } from './meta-form-discovery';
import { approvedForm, recordDiscoveredForm } from './meta-form-registry';
import { mapApprovedFormLead } from './meta-dynamic-form-policy';
import type { InternalMetaLead } from './meta-lead-input';

type Db = NonNullable<typeof mongoose.connection.db>;
type Env = Record<string, string | undefined>;
export type DynamicNotice = { pageId: string; leadId: string; formId: string; providerCreatedAt: Date };
const numeric = (value: unknown): value is string => typeof value === 'string' && /^\d{1,40}$/.test(value);
const iso = (value: string | undefined) => value && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ? Date.parse(value) : NaN;

/** Page metadata needs a Page token; Production exact-ID reads use the verified System User. */
export function dynamicMetaLeadToken(env: Env): string {
  const token = env.VERCEL_ENV === 'production' ? env.META_SYSTEM_USER_ACCESS_TOKEN : env.META_PAGE_ACCESS_TOKEN;
  if (!token) throw Error('Meta lead retrieval credential unavailable');
  return token;
}

/** Dynamic TEST admission requires Meta's test-lead membership for this exact form. */
export async function admitDynamicMetaTestLead(id: string, formId: string, env: Env,
  fetcher: typeof fetch = fetch): Promise<boolean> {
  if (env.VERCEL_ENV !== 'preview' || !numeric(id) || !numeric(formId) ||
      dynamicMetaAdmissionStart(env) === null) return false;
  const token = env.META_PAGE_ACCESS_TOKEN, secret = env.META_APP_SECRET, version = env.META_GRAPH_API_VERSION;
  if (!token || !secret || !/^v\d+\.\d+$/.test(version || '')) throw Error('Synthetic Meta credential unavailable');
  const proof = createHmac('sha256', secret).update(token).digest('hex');
  const headers = { Authorization: `Bearer ${token}` };
  const listUrl = new URL(`https://graph.facebook.com/${version}/${formId}/test_leads`);
  listUrl.searchParams.set('fields', 'id');
  listUrl.searchParams.set('limit', '100');
  listUrl.searchParams.set('appsecret_proof', proof);
  const listing = await fetcher(listUrl, { headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!listing.ok) throw Error('Meta test-lead membership unavailable');
  const listed = await listing.json() as { data?: { id?: string }[] };
  if (!Array.isArray(listed.data) || listed.data.length > 100 || !listed.data.some(item => item.id === id)) return false;
  const leadUrl = new URL(`https://graph.facebook.com/${version}/${id}`);
  leadUrl.searchParams.set('fields', 'id,form_id,created_time');
  leadUrl.searchParams.set('appsecret_proof', proof);
  const result = await fetcher(leadUrl, { headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!result.ok) throw Error('Meta test-lead identity unavailable');
  const lead = await result.json() as { id?: string; form_id?: string; created_time?: string };
  const created = Date.parse(lead.created_time || ''), start = iso(env.META_TEST_NOT_BEFORE), end = iso(env.META_TEST_ADMISSION_EXPIRES_AT);
  return lead.id === id && lead.form_id === formId && Number.isFinite(created) &&
    Number.isFinite(start) && Number.isFinite(end) && created >= start && created <= end;
}

/** A single stable activation boundary prevents historical form-lead imports. */
export function dynamicMetaAdmissionStart(env: Env, now = Date.now()): number | null {
  if (env.META_DYNAMIC_FORMS_ENABLED !== '1' || env.META_EXTERNAL_ENABLED !== '1' ||
      env.META_WEBHOOK_RECEIPT_ONLY === '1') return null;
  if (env.VERCEL_ENV === 'production') {
    const start = iso(env.META_DYNAMIC_NOT_BEFORE);
    return env.META_PRODUCTION_INGESTION_ENABLED === '1' && env.VERCEL === '1' &&
      env.VERCEL_PROJECT_ID === 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A' &&
      env.META_TEST_ONLY === undefined && Number.isFinite(start) && start <= now ? start : null;
  }
  if (env.VERCEL_ENV !== 'preview' || env.META_TEST_ONLY !== '1' ||
      env.META_TEST_INGESTION_ENABLED !== '1' || env.CRM_EMAIL_NOTIFICATIONS_ENABLED !== '0' ||
      env.META_CRM_EMAIL_NOTIFICATIONS_ENABLED !== '0' || env.META_POLLING_ENABLED === '1') return null;
  try { resolveNoidaStagingMongoUri(env); } catch { return null; }
  const start = iso(env.META_TEST_NOT_BEFORE), end = iso(env.META_TEST_ADMISSION_EXPIRES_AT);
  return Number.isFinite(start) && Number.isFinite(end) && end > start &&
    end - start <= 30 * 60_000 && now >= start && now <= end ? start : null;
}

/** Parse only metadata from an HMAC-verified Page leadgen body. */
export function dynamicMetaNotices(body: unknown, pageId: string): DynamicNotice[] {
  const data = body as { object?: unknown; entry?: { id?: unknown; time?: unknown; changes?: { field?: unknown; value?: Record<string, unknown> }[] }[] };
  if (!numeric(pageId) || data?.object !== 'page' || !Array.isArray(data.entry) || data.entry.length > 20) throw Error('Invalid Meta notification');
  const notices: DynamicNotice[] = [];
  for (const entry of data.entry) {
    if (entry.id !== pageId || !Array.isArray(entry.changes) || entry.changes.length > 20) throw Error('Meta Page denied');
    for (const change of entry.changes) {
      if (change.field !== 'leadgen') continue;
      const value = change.value;
      if (!value || !numeric(value.leadgen_id) || !numeric(value.form_id) || value.page_id !== pageId ||
          !Number.isSafeInteger(value.created_time) || Number(value.created_time) < 1 ||
          !Number.isSafeInteger(entry.time) || Number(entry.time) < Number(value.created_time)) throw Error('Invalid Meta lead event');
      notices.push({ pageId, leadId: value.leadgen_id, formId: value.form_id,
        providerCreatedAt: new Date(Number(value.created_time) * 1000) });
      if (notices.length > 20) throw Error('Meta event batch too large');
    }
  }
  return notices;
}

/** Metadata and IDs only; an unknown form never reaches the CRM ingestion queue. */
export async function reviewDynamicNotice(db: Db, notice: DynamicNotice, env: Env, fetcher: typeof fetch = fetch, now = new Date()) {
  const start = dynamicMetaAdmissionStart(env, now.getTime());
  if (start === null) throw Error('Dynamic Meta ingestion disabled');
  if (notice.providerCreatedAt.getTime() < start || notice.providerCreatedAt.getTime() > now.getTime() + 60_000) return false;
  if (env.VERCEL_ENV === 'preview' && !await admitDynamicMetaTestLead(notice.leadId, notice.formId, env, fetcher)) return false;
  const snapshot = await discoverOneForm(notice.formId, notice.pageId, new Set([notice.pageId]), env, fetcher);
  await recordDiscoveredForm(db, snapshot, now);
  const approved = await approvedForm(db, notice.pageId, notice.formId);
  if (!approved || notice.providerCreatedAt.getTime() < Date.parse(approved.policy.activatedAt)) {
    await db.collection<{ _id: string; pageId: string; leadId: string; formId: string; reason: string; createdAt: Date }>('crm-meta-form-quarantine').updateOne(
      { _id: `${notice.pageId}:${notice.leadId}` },
      { $setOnInsert: { pageId: notice.pageId, leadId: notice.leadId, formId: notice.formId,
        reason: approved ? 'before-policy-activation' : 'form-review-required', createdAt: now } }, { upsert: true });
    return false;
  }
  return true;
}

/** Exact-ID only: no form /leads pagination and no customer details in logs. */
export async function retrieveDynamicMetaLead(id: string, pageId: string, formId: string, providerCreatedAt: Date,
  db: Db, env: Env, fetcher: typeof fetch = fetch): Promise<InternalMetaLead> {
  const start = dynamicMetaAdmissionStart(env);
  if (start === null || !numeric(id) || !numeric(pageId) || !numeric(formId) ||
      !Number.isFinite(providerCreatedAt.getTime()) || providerCreatedAt.getTime() < start) throw Error('Dynamic Meta event unavailable');
  if (env.VERCEL_ENV === 'preview' && !await admitDynamicMetaTestLead(id, formId, env, fetcher)) throw Error('Synthetic lead not admitted');
  const snapshot = await discoverOneForm(formId, pageId, new Set([pageId]), env, fetcher);
  await recordDiscoveredForm(db, snapshot);
  const approved = await approvedForm(db, pageId, formId);
  if (!approved || providerCreatedAt.getTime() < Date.parse(approved.policy.activatedAt)) throw Error('Meta form requires review');
  const token = dynamicMetaLeadToken(env), secret = env.META_APP_SECRET, version = env.META_GRAPH_API_VERSION;
  if (!secret || !/^v\d+\.\d+$/.test(version || '')) throw Error('Meta credentials unavailable');
  const url = new URL(`https://graph.facebook.com/${version}/${id}`);
  url.searchParams.set('fields', 'id,form_id,created_time,field_data,campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name');
  url.searchParams.set('appsecret_proof', createHmac('sha256', secret).update(token).digest('hex'));
  const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error('Meta exact-ID retrieval unavailable');
  const raw = await response.json() as Record<string, unknown>;
  if (raw.id !== id || raw.form_id !== formId || Date.parse(String(raw.created_time || '')) < start ||
      Math.abs(Date.parse(String(raw.created_time || '')) - providerCreatedAt.getTime()) > 60_000) throw Error('Meta lead identity or event time mismatch');
  return mapApprovedFormLead(raw, approved.snapshot, approved.policy);
}
