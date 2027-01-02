import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolveNoidaStagingMongoUri } from '../../lib/noida-staging-runtime.ts';
import { verifyTestTarget } from './verify-test-target.mjs';

const projectId = 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A';
const host = 'cluster0.zshxfui.mongodb.net';
const database = 'omana-phase5-crm-stage-20261017a';
const lookup = spawnSync('/usr/bin/security', [
  'find-generic-password', '-s', 'noida-crm-test-uri-20261119', '-w',
], { encoding: 'utf8', maxBuffer: 16_384 });
if (lookup.status !== 0 || !lookup.stdout?.trim()) {
  console.error('BLOCKED: authorized TEST Keychain item unavailable');
  process.exit(1);
}

let uri;
try {
  uri = new URL(lookup.stdout.trim());
  uri.searchParams.set('authSource', 'admin');
  uri.searchParams.set('tls', 'true');
  uri.searchParams.set('w', 'majority');
  const env = {
    PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
    MONGODB_URI: uri.toString(),
    PAYLOAD_SECRET: randomBytes(48).toString('hex'),
    OMANA_RELEASE_ENV: 'test',
    OMANA_TEST_MONGODB_HOST: host,
    OMANA_TEST_MONGODB_DATABASE: database,
    VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_PROJECT_ID: projectId,
    NOIDA_STAGING_MODE: '1', NOIDA_STAGING_PROJECT_ID: projectId,
    NOIDA_SMTP_DELIVERY_ENABLED: '0', CRM_EMAIL_NOTIFICATIONS_ENABLED: '0',
    BROKER_AUTO_DELETE_ENABLED: '0', BROKER_EMAIL_DELIVERY_ENABLED: '0',
    META_CRM_INGESTION_ENABLED: '0', META_CRM_POLLING_ENABLED: '0',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  verifyTestTarget(env);
  resolveNoidaStagingMongoUri(env);
  console.log('PASS: exact TEST target and application staging guard');
  const build = spawnSync('npm', ['run', 'build'], {
    cwd: process.cwd(), env, encoding: 'utf8', timeout: 180_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  // Keep build output in memory: framework errors can echo configuration.
  console.log(JSON.stringify({ buildExitCode: build.status, timedOut: build.error?.code === 'ETIMEDOUT' }));
  if (build.status !== 0) {
    console.error('BLOCKED: isolated TEST production-mode build failed');
    process.exitCode = 1;
  } else console.log('PASS: isolated TEST production-mode build');
} catch {
  console.error('BLOCKED: TEST identity or staging guard rejected the target');
  process.exitCode = 1;
}
