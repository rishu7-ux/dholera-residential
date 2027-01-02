import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyTestTarget } from '../../scripts/release/verify-test-target.mjs';

const env = {
  OMANA_RELEASE_ENV: 'test', MONGODB_URI: 'mongodb+srv://synthetic:synthetic@test.example.invalid/omana-synthetic-test',
  OMANA_TEST_MONGODB_HOST: 'test.example.invalid', OMANA_TEST_MONGODB_DATABASE: 'omana-synthetic-test',
  PRODUCTION_MONGODB_DATABASE: 'omana-live',
};
test('exact synthetic TEST identity passes', () => assert.deepEqual(verifyTestTarget(env), { status: 'PASS' }));
test('wrong host, database, environment, or missing allowlist blocks', () => {
  for (const change of [
    { OMANA_TEST_MONGODB_HOST: 'production.example.invalid' },
    { OMANA_TEST_MONGODB_DATABASE: 'omana-live' },
    { PRODUCTION_MONGODB_DATABASE: 'omana-synthetic-test' },
    { VERCEL_ENV: 'production' },
    { OMANA_RELEASE_ENV: 'production' },
    { OMANA_TEST_MONGODB_HOST: undefined },
    { MONGODB_URI: 'not-a-uri' },
  ]) assert.throws(() => verifyTestTarget({ ...env, ...change }));
});
