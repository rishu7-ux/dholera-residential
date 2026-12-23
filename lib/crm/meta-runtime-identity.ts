import { createHash, timingSafeEqual } from 'node:crypto';
import { resolveNoidaStagingMongoUri } from '../noida-staging-runtime';

type Environment = Record<string, string | undefined>;
type Database = { databaseName: string; command: (command: { ping: 1 }) => Promise<unknown> };
const PROJECT_ID = 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (status: number, result: 'PASS' | 'FAIL') => Response.json({ result }, { status, headers });

async function emptyBody(request: Request): Promise<boolean> {
  if (request.headers.get('content-length') && request.headers.get('content-length') !== '0') return false;
  if (request.body === null) return true;
  const reader = request.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        for (let count = 0; count < 8; count++) {
          const { done, value } = await reader.read();
          if (done) return true;
          if (value.byteLength > 0) return false;
        }
        return false;
      })(),
      new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), 1000); }),
    ]);
  } catch { return false; }
  finally { clearTimeout(timer); void reader.cancel().catch(() => {}); }
}

/** Narrow, short-lived diagnostic. No database listing or customer query is performed. */
export function createMetaRuntimeIdentityHandler(
  env: Environment,
  connect: () => Promise<Database>,
  now: () => number = Date.now,
) {
  return async (request: Request): Promise<Response> => {
    const expiry = env.META_RUNTIME_IDENTITY_EXPIRES_AT || '';
    const expiresAt = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(expiry)
      ? Date.parse(expiry) : NaN;
    const remaining = expiresAt - now();
    const secret = env.CRON_SECRET || '';
    const provided = request.headers.get('authorization') || '';
    const expectedAuth = `Bearer ${secret}`;
    const authenticated = secret.length >= 32 && provided.length === expectedAuth.length &&
      timingSafeEqual(createHash('sha256').update(provided).digest(),
        createHash('sha256').update(expectedAuth).digest());
    if (request.method !== 'POST' ||
        env.VERCEL !== '1' || env.VERCEL_PROJECT_ID !== PROJECT_ID ||
        !['preview', 'production'].includes(env.VERCEL_ENV || '') ||
        !Number.isFinite(remaining) || remaining <= 0 || remaining > 15 * 60 * 1000 ||
        !authenticated) return reply(404, 'FAIL');
    if (!(await emptyBody(request))) return reply(404, 'FAIL');

    try {
      const uri = resolveNoidaStagingMongoUri(env);
      if (!uri) return reply(503, 'FAIL');
      const parsed = new URL(uri);
      const configuredDatabase = decodeURIComponent(parsed.pathname.slice(1));
      if (parsed.protocol !== 'mongodb+srv:' ||
          !configuredDatabase || !env.META_RUNTIME_EXPECTED_DB || !env.META_RUNTIME_EXPECTED_HOST ||
          configuredDatabase !== env.META_RUNTIME_EXPECTED_DB ||
          parsed.hostname.toLowerCase() !== env.META_RUNTIME_EXPECTED_HOST.toLowerCase()) return reply(503, 'FAIL');
      const db = await connect();
      if (db.databaseName !== configuredDatabase) return reply(503, 'FAIL');
      const ping = await db.command({ ping: 1 }) as { ok?: unknown };
      if (ping?.ok !== 1) return reply(503, 'FAIL');
      return reply(200, 'PASS');
    } catch { return reply(503, 'FAIL'); }
  };
}
