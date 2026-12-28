import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { dynamicMetaAdmissionStart, dynamicMetaLeadToken, dynamicMetaNotices } from '../../lib/crm/meta-dynamic-flow';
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
