import { createHash, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';
import connectDB from '../../../../../lib/mongodb';
import { discoverPageForms } from '../../../../../lib/crm/meta-form-discovery';
import { recordDiscoveredForm } from '../../../../../lib/crm/meta-form-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const headers = { 'Cache-Control': 'private, no-store' };
const reply = (status: number, value: Record<string, unknown>) => Response.json(value, { status, headers });
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return false;
  return timingSafeEqual(createHash('sha256').update(request.headers.get('authorization') || '').digest(),
    createHash('sha256').update(`Bearer ${secret}`).digest());
}
function enabled() {
  if (process.env.META_DYNAMIC_FORMS_ENABLED !== '1' || process.env.META_EXTERNAL_ENABLED !== '1') return false;
  if (process.env.VERCEL_ENV === 'production') return process.env.VERCEL_PROJECT_ID === 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A';
  return process.env.VERCEL_ENV === 'preview' && process.env.META_TEST_ONLY === '1' &&
    process.env.CRM_EMAIL_NOTIFICATIONS_ENABLED === '0';
}

/** Form metadata discovery only: never reads the /leads edge or writes CRM leads. */
export async function GET(request: Request) {
  if (!authorized(request)) return reply(401, { error: 'Unauthorized' });
  if (!enabled()) return reply(503, { status: 'disabled' });
  const pageId = process.env.META_PAGE_ID;
  if (!pageId) return reply(503, { status: 'Page unavailable' });
  try {
    await connectDB();
    const db = mongoose.connection.db;
    if (!db) throw Error('TEST database unavailable');
    const snapshots = await discoverPageForms(pageId, new Set([pageId]), process.env);
    let pending = 0, approved = 0;
    for (const snapshot of snapshots) {
      const record = await recordDiscoveredForm(db, snapshot);
      if (record.status === 'pending-review') pending++;
      else if (record.status === 'approved' || record.status === 'auto-approved') approved++;
    }
    return reply(200, { discovered: snapshots.length, pending, approved });
  } catch { return reply(503, { error: 'Meta form discovery unavailable' }); }
}
