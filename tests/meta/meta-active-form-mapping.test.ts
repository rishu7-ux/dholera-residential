import assert from 'node:assert/strict';
import { it } from 'node:test';
import { activeOtpFormId, otpCandidateKeys, otpConsentKey, otpFormId, otpOptionLabels } from '../../lib/crm/meta-otp-candidate-mapping';
import { approvedContactNotice, contactNoticeSha256 } from '../../lib/crm/meta-sheets-consent';
import { retrieveMetaLead } from '../../lib/crm/meta-webhook';
import { metaQueueWorkerEnabled } from '../../lib/crm/meta-worker-gate';
import { admitMetaTestLead } from '../../lib/crm/meta-test-scope';

const id = '777888999000111';
const policy = JSON.stringify({ [activeOtpFormId]: { verified: true, column: otpConsentKey,
  affirmativeAnswer: 'yes,i_agree', negativeAnswer: 'no,_i_donot_agree',
  disclosureVersion: 'SYNTHETIC_ACTIVE_FORM_REVIEW', disclosureSha256: contactNoticeSha256 } });
const answers = { budget: Object.keys(otpOptionLabels.budget), visit: Object.keys(otpOptionLabels.visit), purchase: Object.keys(otpOptionLabels.purchase) };
const answerPolicy = JSON.stringify({ [activeOtpFormId]: { verified: true, ...answers } });
const row: Record<string, string> = { full_name: 'Synthetic Active Form', phone_number: '9876543210', email: 'synthetic@example.invalid',
  [otpCandidateKeys.budget]: '₹20–30_lakhs', [otpCandidateKeys.visit]: 'with_in_7_days_',
  [otpCandidateKeys.purchase]: 'with_in_15_days_', [otpConsentKey]: 'yes,i_agree' };
const env = { META_EXTERNAL_ENABLED: '1', META_PAGE_ACCESS_TOKEN: 'synthetic-token', META_APP_SECRET: 'synthetic-secret',
  META_PAGE_ID: '456', META_GRAPH_API_VERSION: 'v99.0', META_APPROVED_FORM_IDS: activeOtpFormId,
  META_FORM_CONSENT_APPROVED: '1', META_SHEETS_QUESTION_CONSENT_POLICIES: policy,
  META_OTP_ANSWER_MAPPING_POLICIES: answerPolicy };
const fetchLead = (fields: Record<string, string>): typeof fetch => async () => Response.json({ id, form_id: activeOtpFormId,
  created_time: '2026-12-26T10:00:00Z', field_data: Object.entries(fields).map(([name, value]) => ({ name, values: [value] })) });

it('keeps the active form closed until separately allowlisted and its consent policy verified', async () => {
  await assert.rejects(() => retrieveMetaLead(id, '456', { ...env, META_APPROVED_FORM_IDS: otpFormId }, fetchLead(row)));
  await assert.rejects(() => retrieveMetaLead(id, '456', { ...env, META_SHEETS_QUESTION_CONSENT_POLICIES: undefined }, fetchLead(row)));
  await assert.rejects(() => retrieveMetaLead(id, '456', { ...env, META_OTP_ANSWER_MAPPING_POLICIES: undefined }, fetchLead(row)));
});

it('maps only approved active-form Yes consent and exact selected answer keys', async () => {
  assert.equal(approvedContactNotice.includes('Omana Projects'), true);
  const lead = await retrieveMetaLead(id, '456', env, fetchLead(row));
  assert.equal(lead.formId, activeOtpFormId);
  assert.equal(lead.consentEvidence?.basis, 'exported-contact-question');
  assert.equal(lead.consentEvidence?.question?.answer, 'yes,i_agree');
  assert.equal(lead.name, row.full_name);
  assert.equal(lead.phone, row.phone_number);
  assert.equal(lead.email, row.email);
  assert.equal(lead.plotBudget, '₹20–30 Lakhs');
  assert.equal(lead.visitPreference, 'With in 7 Days');
  assert.equal(lead.purchaseTiming, 'With In 15 Days');
});

it('rejects No, missing consent, unapproved options and mismatched disclosure separately', async () => {
  await assert.rejects(() => retrieveMetaLead(id, '456', env, fetchLead({ ...row, [otpConsentKey]: 'no,_i_donot_agree' })));
  const missing = { ...row }; delete missing[otpConsentKey];
  await assert.rejects(() => retrieveMetaLead(id, '456', env, fetchLead(missing)));
  await assert.rejects(() => retrieveMetaLead(id, '456', env, fetchLead({ ...row, [otpCandidateKeys.budget]: 'other' })));
  const wrongNotice = JSON.stringify({ [activeOtpFormId]: { verified: true, column: otpConsentKey,
    affirmativeAnswer: 'yes,i_agree', negativeAnswer: 'no,_i_donot_agree', disclosureVersion: 'wrong', disclosureSha256: 'wrong' } });
  await assert.rejects(() => retrieveMetaLead(id, '456', { ...env, META_SHEETS_QUESTION_CONSENT_POLICIES: wrongNotice }, fetchLead(row)));
});

it('does not turn on the TEST worker or admit a different form by default', () => {
  assert.equal(metaQueueWorkerEnabled({ VERCEL_ENV: 'preview', META_TEST_ADMISSION_FORM_ID: activeOtpFormId }), false);
});

it('admits only a Meta-listed active-form TEST ID within its own short window', async () => {
  const now = Date.now();
  const stage = { ...env, VERCEL: '1', VERCEL_ENV: 'preview',
    VERCEL_PROJECT_ID: 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A', NOIDA_STAGING_MODE: '1',
    NOIDA_STAGING_PROJECT_ID: 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A', NOIDA_SMTP_DELIVERY_ENABLED: '0',
    CRM_EMAIL_NOTIFICATIONS_ENABLED: '0', META_TEST_ONLY: '1', META_TEST_DYNAMIC_ADMISSION: '1',
    META_TEST_ADMISSION_FORM_ID: activeOtpFormId,
    META_TEST_NOT_BEFORE: new Date(now - 60_000).toISOString(),
    META_TEST_ADMISSION_EXPIRES_AT: new Date(now + 60_000).toISOString(),
    MONGODB_URI: 'mongodb+srv://noida_stage_app:synthetic-password@cluster0.zshxfui.mongodb.net/omana-phase5-crm-stage-20261017a?authSource=admin&tls=true' };
  const fetcher: typeof fetch = async url => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith(`/${activeOtpFormId}/test_leads`)) return Response.json({ data: [{ id }] });
    if (path.endsWith(`/${id}`)) return Response.json({ id, form_id: activeOtpFormId, created_time: new Date(now).toISOString() });
    throw Error('unexpected Graph path');
  };
  assert.equal(await admitMetaTestLead(id, stage, fetcher), true);
  assert.equal(await admitMetaTestLead(id, { ...stage, META_TEST_ADMISSION_EXPIRES_AT: new Date(now - 1).toISOString() }, fetcher), false);
  assert.equal(metaQueueWorkerEnabled(stage, now), false);
});
