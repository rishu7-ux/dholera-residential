import { createHash, timingSafeEqual } from 'node:crypto';
import { resolveNoidaStagingMongoUri } from '../noida-staging-runtime';

type Environment = Record<string, string | undefined>;
type CheckDatabase = (uri: string) => Promise<boolean>;

const PROJECT_ID = 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A';
const DATABASE_HOST = 'dholera.wfgzru7.mongodb.net';
const DATABASE_NAME = 'test';
const MAX_LIFETIME_MS = 15 * 60 * 1000;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (status: number, result: 'PASS' | 'FAIL') => Response.json({ result }, { status, headers });

/** Production-only identity check. It never reads collections or changes CRM records. */
export function createMetaProductionIdentityHandler(
  env: Environment,
  checkDatabase: CheckDatabase,
  now: () => number = Date.now,
) {
  return async (request: Request): Promise<Response> => {
    const expiry = env.META_PROD_IDENTITY_EXPIRES_AT || '';
    const expiresAt = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(expiry)
      ? Date.parse(expiry) : NaN;
    const remaining = expiresAt - now();
    const secret = env.META_PROD_IDENTITY_TOKEN || '';
    const supplied = request.headers.get('authorization') || '';
    const expected = `Bearer ${secret}`;
    const authenticated = secret.length >= 43 && /^[A-Za-z0-9_-]+$/.test(secret) &&
      secret !== env.CRON_SECRET && supplied.length === expected.length &&
      timingSafeEqual(createHash('sha256').update(supplied).digest(), createHash('sha256').update(expected).digest());

    if (request.method !== 'POST' || new URL(request.url).search !== '' || request.body !== null ||
        new URL(request.url).hostname !== env.VERCEL_URL ||
        env.VERCEL !== '1' || env.VERCEL_ENV !== 'production' || env.VERCEL_PROJECT_ID !== PROJECT_ID ||
        env.NOIDA_STAGING_MODE !== undefined || env.NOIDA_STAGING_PROJECT_ID !== undefined ||
        env.META_TEST_ONLY !== undefined || env.META_TEST_INGESTION_ENABLED !== undefined ||
        env.META_TEST_DYNAMIC_ADMISSION !== undefined ||
        env.META_PROD_IDENTITY_ENABLED !== '1' ||
        env.META_EXTERNAL_ENABLED === '1' || env.META_PRODUCTION_INGESTION_ENABLED === '1' ||
        env.META_QUEUE_WORKER_ENABLED === '1' || env.META_CRM_EMAIL_NOTIFICATIONS_ENABLED === '1' ||
        !Number.isFinite(remaining) || remaining <= 0 || remaining > MAX_LIFETIME_MS ||
        !authenticated) return reply(404, 'FAIL');

    try {
      const uri = resolveNoidaStagingMongoUri(env);
      if (!uri) return reply(503, 'FAIL');
      const parsed = new URL(uri);
      const database = decodeURIComponent(parsed.pathname.slice(1));
      if (parsed.protocol !== 'mongodb+srv:' || parsed.hostname.toLowerCase() !== DATABASE_HOST ||
          parsed.port !== '' || database !== DATABASE_NAME || parsed.hash !== '' ||
          env.NODE_TLS_REJECT_UNAUTHORIZED === '0') return reply(503, 'FAIL');
      const passed = await checkDatabase(uri);
      return reply(passed ? 200 : 503, passed ? 'PASS' : 'FAIL');
    } catch {
      return reply(503, 'FAIL');
    }
  };
}
