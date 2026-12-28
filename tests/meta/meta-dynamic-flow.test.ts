import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { admitDynamicMetaTestLead, dynamicMetaAdmissionStart, dynamicMetaLeadToken, dynamicMetaNotices } from '../../lib/crm/meta-dynamic-flow';
import { validMetaSignature } from '../../lib/crm/meta-webhook';

const pageId = '553642847833834', formId = '1748569023453453';
const created = Math.floor(Date.parse('2026-12-28T08:00:00.000Z') / 1000);
const payload = { object: 'page', entry: [{ id: pageId, time: created + 1, changes: [{ field: 'leadgen',
  value: { page_id: pageId, form_id: formId, leadgen_id: '9000111222333', created_time: created } }] }] };

test('signed dynamic webhook extracts only same-Page fresh lead IDs and form IDs', () => {
  const raw = Buffer.from(JSON.stringify(payload));
  const signature = `sha256=${createHmac('sha256', 'synthetic-secret').update(raw).digest('hex')}`;
  assert.equal(validMetaSignature(raw, signature, 'synthetic-secret'), true);
  assert.equal(validMetaSignature(raw, signature, 'other-secret'), false);
  assert.deepEqual(dynamicMetaNotices(payload, pageId).map(({ leadId, formId: id }) => [leadId, id]), [['9000111222333', formId]]);
  assert.throws(() => dynamicMetaNotices(payload, '999'));
  assert.throws(() => dynamicMetaNotices({ ...payload, entry: [{ ...payload.entry[0], changes: [{ field: 'leadgen', value:
    { ...payload.entry[0]!.changes[0]!.value, created_time: 'bad' } }] }] }, pageId));
});

test('production dynamic admission requires exact activation gate and deployment identity', () => {
  const env = { META_DYNAMIC_FORMS_ENABLED: '1', META_EXTERNAL_ENABLED: '1',
    META_PRODUCTION_INGESTION_ENABLED: '1', META_DYNAMIC_NOT_BEFORE: '2026-12-28T08:00:00.000Z',
    VERCEL_ENV: 'production', VERCEL: '1', VERCEL_PROJECT_ID: 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A' };
  const now = Date.parse('2026-12-28T08:01:00.000Z');
  assert.equal(dynamicMetaAdmissionStart(env, now), Date.parse(env.META_DYNAMIC_NOT_BEFORE));
  for (const change of [{ META_PRODUCTION_INGESTION_ENABLED: '0' }, { META_DYNAMIC_NOT_BEFORE: undefined },
    { VERCEL_PROJECT_ID: 'other' }, { META_TEST_ONLY: '1' }])
    assert.equal(dynamicMetaAdmissionStart({ ...env, ...change }, now), null);
});

test('Production exact-ID retrieval requires the System User while TEST retains its Page token', () => {
  assert.equal(dynamicMetaLeadToken({ VERCEL_ENV: 'production', META_PAGE_ACCESS_TOKEN: 'page',
    META_SYSTEM_USER_ACCESS_TOKEN: 'system-user' }), 'system-user');
  assert.throws(() => dynamicMetaLeadToken({ VERCEL_ENV: 'production', META_PAGE_ACCESS_TOKEN: 'page' }));
  assert.equal(dynamicMetaLeadToken({ VERCEL_ENV: 'preview', META_PAGE_ACCESS_TOKEN: 'page' }), 'page');
});

test('dynamic TEST admission requires Meta listing and exact form identity without a form environment allowlist', async () => {
  const now = Date.now(), createdTime = new Date(now).toISOString();
  const env = { VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_PROJECT_ID: 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',
    NOIDA_STAGING_MODE: '1', NOIDA_STAGING_PROJECT_ID: 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',
    MONGODB_URI: 'mongodb+srv://noida_stage_app:synthetic@cluster0.zshxfui.mongodb.net/omana-phase5-crm-stage-20261017a?tls=true&authSource=admin&w=majority',
    NOIDA_SMTP_DELIVERY_ENABLED: '0', CRM_EMAIL_NOTIFICATIONS_ENABLED: '0', META_CRM_EMAIL_NOTIFICATIONS_ENABLED: '0',
    META_POLLING_ENABLED: '0', META_DYNAMIC_FORMS_ENABLED: '1', META_EXTERNAL_ENABLED: '1', META_TEST_ONLY: '1',
    META_TEST_INGESTION_ENABLED: '1', META_TEST_NOT_BEFORE: new Date(now - 60_000).toISOString(),
    META_TEST_ADMISSION_EXPIRES_AT: new Date(now + 60_000).toISOString(),
    META_PAGE_ACCESS_TOKEN: 'synthetic-page-token', META_APP_SECRET: 'synthetic-secret', META_GRAPH_API_VERSION: 'v27.0' };
  const fetcher = (async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/test_leads')) return Response.json({ data: [{ id: '12345' }] });
    return Response.json({ id: '12345', form_id: '67890', created_time: createdTime });
  }) as typeof fetch;
  assert.equal(await admitDynamicMetaTestLead('12345', '67890', env, fetcher), true);
  assert.equal(await admitDynamicMetaTestLead('12345', '99999', env, fetcher), false);
  assert.equal(await admitDynamicMetaTestLead('54321', '67890', env, fetcher), false);
  assert.equal(await admitDynamicMetaTestLead('12345', '67890', { ...env, META_TEST_INGESTION_ENABLED: '0' }, fetcher), false);
});
