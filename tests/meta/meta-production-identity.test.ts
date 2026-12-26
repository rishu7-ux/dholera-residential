import assert from 'node:assert/strict';
import test from 'node:test';
import { createMetaProductionIdentityHandler } from '../../lib/crm/meta-production-identity';

const now = Date.parse('2026-12-24T09:00:00.000Z');
const token = 'D'.repeat(48);
const uri = 'mongodb+srv://synthetic:synthetic@dholera.wfgzru7.mongodb.net/test?authSource=admin&tls=true';
const env = {
  VERCEL: '1', VERCEL_ENV: 'production', VERCEL_PROJECT_ID: 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',
  VERCEL_URL: 'stage.invalid',
  MONGODB_URI: uri, META_PROD_IDENTITY_ENABLED: '1', META_PROD_IDENTITY_TOKEN: token,
  META_PROD_IDENTITY_EXPIRES_AT: '2026-12-24T09:10:00.000Z', CRON_SECRET: 'C'.repeat(48),
  META_EXTERNAL_ENABLED: '0', META_PRODUCTION_INGESTION_ENABLED: '0',
  META_QUEUE_WORKER_ENABLED: '0', META_CRM_EMAIL_NOTIFICATIONS_ENABLED: '0',
};
const request = (authorization = `Bearer ${token}`, url = 'https://stage.invalid/api/internal/meta-production-identity', body?: string) =>
  new Request(url, { method: 'POST', headers: { authorization }, body });

test('separate credential authorizes only a short-lived, sanitized Production ping', async () => {
  let checks = 0;
  const handler = createMetaProductionIdentityHandler(env, async target => {
    assert.equal(target, uri);
    checks++;
    return true;
  }, () => now);
  const passed = await handler(request());
  assert.equal(passed.status, 200);
  assert.deepEqual(await passed.json(), { result: 'PASS' });
  assert.equal(passed.headers.get('cache-control'), 'private, no-store');
  assert.equal(checks, 1);
  assert.equal((await handler(request(`Bearer ${token}`, undefined, ''))).status, 200);
  assert.equal(checks, 2);
  for (const auth of ['', 'Bearer invalid', `Bearer ${env.CRON_SECRET}`]) {
    const denied = await handler(request(auth));
    assert.equal(denied.status, 404);
    assert.deepEqual(await denied.json(), { result: 'FAIL' });
  }
  assert.equal(checks, 2);
});

test('Production identity, activation and expiry gates fail before connecting', async () => {
  const disallowed = [
    { VERCEL_ENV: 'preview' }, { VERCEL: '0' }, { VERCEL_PROJECT_ID: 'wrong' },
    { VERCEL_URL: 'another-deployment.invalid' },
    { NOIDA_STAGING_MODE: '1' }, { META_TEST_ONLY: '1' }, { META_PROD_IDENTITY_ENABLED: '0' },
    { META_EXTERNAL_ENABLED: '1' }, { META_PRODUCTION_INGESTION_ENABLED: '1' },
    { META_QUEUE_WORKER_ENABLED: '1' }, { META_CRM_EMAIL_NOTIFICATIONS_ENABLED: '1' },
    { META_PROD_IDENTITY_TOKEN: env.CRON_SECRET },
    { META_PROD_IDENTITY_EXPIRES_AT: '2026-12-24T09:16:00.000Z' },
    { META_PROD_IDENTITY_EXPIRES_AT: '2026-12-24T09:00:00.000Z' },
  ];
  let checks = 0;
  for (const change of disallowed) {
    const response = await createMetaProductionIdentityHandler({ ...env, ...change }, async () => {
      checks++;
      return true;
    }, () => now)(request());
    assert.equal(response.status, 404, JSON.stringify(change));
  }
  assert.equal((await createMetaProductionIdentityHandler(
    { ...env, META_PROD_IDENTITY_TOKEN: env.CRON_SECRET },
    async () => { checks++; return true; }, () => now,
  )(request(`Bearer ${env.CRON_SECRET}`))).status, 404);
  const handler = createMetaProductionIdentityHandler(env, async () => { checks++; return true; }, () => now);
  assert.equal((await handler(request(`Bearer ${token}`, 'https://stage.invalid/api/internal/meta-production-identity?x=1'))).status, 404);
  assert.equal((await handler(request(`Bearer ${token}`, undefined, 'unexpected'))).status, 404);
  assert.equal(checks, 0);
});

test('wrong database identity and connection failure return only FAIL', async () => {
  let checks = 0;
  for (const target of [uri.replace('/test?', '/wrong?'), uri.replace('dholera.wfgzru7.mongodb.net', 'wrong.invalid')]) {
    const response = await createMetaProductionIdentityHandler({ ...env, MONGODB_URI: target }, async () => {
      checks++;
      return true;
    }, () => now)(request());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { result: 'FAIL' });
  }
  assert.equal(checks, 0);
  const failed = await createMetaProductionIdentityHandler(env, async () => { throw new Error('synthetic private detail'); }, () => now)(request());
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { result: 'FAIL' });
  assert.equal((await createMetaProductionIdentityHandler(env, async () => true, () => now + 11 * 60_000)(request())).status, 404);
});
