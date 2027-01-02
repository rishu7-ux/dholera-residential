import assert from 'node:assert/strict';

export function verifyTestTarget(env) {
  assert.equal(env.OMANA_RELEASE_ENV, 'test', 'Only isolated TEST is allowed');
  assert.notEqual(env.VERCEL_ENV, 'production');
  const expectedHost = env.OMANA_TEST_MONGODB_HOST;
  const expectedDatabase = env.OMANA_TEST_MONGODB_DATABASE;
  assert.ok(expectedHost && expectedDatabase, 'TEST identity allowlist missing');
  assert.match(expectedDatabase, /(?:test|stage|synthetic)/i);
  const uri = new URL(env.MONGODB_URI);
  assert.ok(['mongodb:', 'mongodb+srv:'].includes(uri.protocol));
  assert.equal(uri.hostname, expectedHost);
  assert.equal(decodeURIComponent(uri.pathname.slice(1)), expectedDatabase);
  assert.notEqual(env.PRODUCTION_MONGODB_DATABASE, expectedDatabase);
  return { status: 'PASS' };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  try { console.log(JSON.stringify(verifyTestTarget(process.env))); }
  catch { console.error('BLOCKED: TEST database identity unverified'); process.exitCode = 1; }
}
