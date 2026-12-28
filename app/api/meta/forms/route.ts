import { getPayload } from 'payload';
import config from '../../../../payload.config';
import { isSuperAdmin } from '../../../../lib/crm/access';
import { discoverPageForms } from '../../../../lib/crm/meta-form-discovery';
import { approveReviewedForm, disableReviewedForm, recordDiscoveredForm, type ReviewInput } from '../../../../lib/crm/meta-form-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
type Context = Awaited<ReturnType<typeof context>>;
async function context(request: Request) {
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!user) return { status: 401 as const };
  if (user.active === false || !isSuperAdmin(user)) return { status: 403 as const };
  const connection = payload.db.connection;
  if (!connection?.db) return { status: 503 as const };
  return { status: 200 as const, user, db: connection.db, client: connection.getClient() };
}
const denied = (status: number) => Response.json({ error: 'Access denied' }, { status, headers });
function reviewFailure(error: unknown): { code: string; status: number } {
  const message = error instanceof Error ? error.message : '';
  if (message === 'Meta form review is stale' || message === 'Meta form review changed concurrently')
    return { code: 'FORM_REVIEW_STALE', status: 409 };
  if (message === 'Meta route office unavailable') return { code: 'ROUTE_OFFICE_UNAVAILABLE', status: 422 };
  const policyErrors: Record<string, string> = {
    'Invalid Meta form review': 'INVALID_REVIEW_INPUT',
    'Meta balanced route requires reviewed database office IDs': 'INVALID_BALANCED_OFFICE_ROUTE',
    'Meta office route requires a database office ID': 'INVALID_OFFICE_ROUTE',
    'Meta OTP or Privacy Policy unavailable': 'OTP_OR_PRIVACY_POLICY_UNAVAILABLE',
    'Meta contact policy requires review': 'CONSENT_POLICY_MISMATCH',
    'Meta field mapping requires review': 'FIELD_MAPPING_MISMATCH',
    'Meta email mapping requires review': 'EMAIL_MAPPING_MISMATCH',
    'Meta answer mapping requires review': 'ANSWER_MAPPING_MISMATCH',
  };
  if (policyErrors[message]) return { code: policyErrors[message], status: 422 };
  if (message === 'Meta form review did not complete') return { code: 'REVIEW_TRANSACTION_INCOMPLETE', status: 503 };
  if (message.startsWith('Meta review operation failed: '))
    return { code: `REVIEW_${message.split(': ')[1].toUpperCase().replace(/-/g, '_')}_FAILED`, status: 503 };
  if (message.includes('Transaction') || message.includes('transaction'))
    return { code: 'REVIEW_TRANSACTION_UNAVAILABLE', status: 503 };
  return { code: 'FORM_REVIEW_UNAVAILABLE', status: 503 };
}
function enabled() {
  return process.env.META_DYNAMIC_FORMS_ENABLED === '1' &&
    process.env.META_EXTERNAL_ENABLED === '1' &&
    (process.env.VERCEL_ENV !== 'production' || process.env.VERCEL_PROJECT_ID === 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A');
}

export async function GET(request: Request) {
  if (!enabled()) return Response.json({ error: 'Meta forms unavailable' }, { status: 503, headers });
  try {
    const state: Context = await context(request);
    if (state.status !== 200) return denied(state.status);
    const docs = await state.db.collection('crm-meta-forms').find({}, { projection: { pageId: 1, formId: 1, snapshot: 1, status: 1,
      policy: 1, revision: 1, firstSeenAt: 1, lastSeenAt: 1, updatedAt: 1 }, sort: { updatedAt: -1 }, limit: 200 }).toArray();
    return Response.json({ forms: docs }, { headers });
  } catch { return Response.json({ error: 'Meta forms unavailable' }, { status: 503, headers }); }
}

export async function POST(request: Request) {
  if (!enabled()) return Response.json({ error: 'Meta forms unavailable' }, { status: 503, headers });
  if (request.headers.get('origin') !== new URL(request.url).origin) return denied(403);
  try {
    const state: Context = await context(request);
    if (state.status !== 200) return denied(state.status);
    const raw = await request.text();
    if (raw.length > 12000) return Response.json({ error: 'Invalid request' }, { status: 400, headers });
    const input = JSON.parse(raw) as { action?: string; pageId?: string; review?: ReviewInput; formId?: string; revision?: number };
    const pageId = process.env.META_PAGE_ID;
    if (!pageId || (input.pageId && input.pageId !== pageId)) return denied(403);
    if (input.action === 'discover') {
      const snapshots = await discoverPageForms(pageId, new Set([pageId]), process.env);
      let pending = 0, approved = 0;
      for (const snapshot of snapshots) {
        const record = await recordDiscoveredForm(state.db, snapshot);
        if (record.status === 'pending-review') pending++; else if (record.status === 'auto-approved' || record.status === 'approved') approved++;
      }
      return Response.json({ discovered: snapshots.length, pending, approved }, { headers });
    }
    if (input.action === 'approve' && input.review?.pageId === pageId) {
      const policy = await approveReviewedForm(state.db,
        { startSession: async () => state.client.startSession() }, input.review, String(state.user.id));
      return Response.json({ approved: true, formId: policy.formId, revision: policy.revision }, { headers });
    }
    if (input.action === 'disable' && input.formId && input.revision) {
      await disableReviewedForm(state.db, { startSession: async () => state.client.startSession() },
        { pageId, formId: input.formId, revision: input.revision }, String(state.user.id));
      return Response.json({ disabled: true, formId: input.formId }, { headers });
    }
    return Response.json({ error: 'Invalid request' }, { status: 400, headers });
  } catch (error) {
    const failure = reviewFailure(error);
    console.error('meta_forms_action_failed', failure.code);
    return Response.json({ error: failure.code }, { status: failure.status, headers });
  }
}
