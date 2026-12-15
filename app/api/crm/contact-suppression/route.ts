import {getPayload} from 'payload';
import config from '../../../../payload.config';
import {isSuperAdmin, relationshipId} from '../../../../lib/crm/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', Vary:'Cookie, Authorization'};
const fail = (status:number, error:string) => Response.json({error},{status,headers});
const allowed = ['phone','email','whatsapp'] as const;
type Channel = typeof allowed[number];
const oid = (s:string) => /^[a-f\d]{24}$/i.test(s);

export async function GET(request:Request) {
  try {
    const leadId = new URL(request.url).searchParams.get('leadId') || '';
    if (!oid(leadId)) return fail(400,'Invalid lead ID');
    const payload = await getPayload({config});
    const {user} = await payload.auth({headers:request.headers});
    if (!user || user.active === false || (!isSuperAdmin(user) && !['team-leader','salesperson'].includes(String(user.role)))) return fail(401,'Authentication required');
    let lead;
    try { lead = await payload.findByID({collection:'central-leads',id:leadId,depth:0,user,overrideAccess:false}); }
    catch { return fail(404,'Lead unavailable'); }
    if (!lead) return fail(404,'Lead unavailable');
    const raw = (lead as unknown as {contactSuppression?:Record<string,unknown>}).contactSuppression;
    const channels = Object.fromEntries(allowed.map(channel => [channel, raw?.[channel] === 'suppressed' ? 'suppressed' : 'unknown']));
    return Response.json({channels},{headers});
  } catch { return fail(503,'Contact suppression unavailable'); }
}

export async function POST(request:Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return fail(403,'Same-origin request required');
  try {
    const body = await request.text();
    if (body.length > 2048) return fail(413,'Request too large');
    let data:Record<string,unknown>;
    try { data = JSON.parse(body); } catch { return fail(400,'Invalid request'); }
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(k => !['leadId','kind','channels'].includes(k)) ||
      typeof data.leadId !== 'string' || !oid(data.leadId) || typeof data.kind !== 'string' || !['withdrawal','objection'].includes(data.kind) ||
      !Array.isArray(data.channels) || data.channels.length < 1 || data.channels.length > 3 ||
      data.channels.some(c => !allowed.includes(c as Channel)) || new Set(data.channels).size !== data.channels.length) return fail(400,'Invalid suppression request');
    const payload = await getPayload({config});
    const {user} = await payload.auth({headers:request.headers});
    if (!user || user.active === false || (!isSuperAdmin(user) && !['team-leader','salesperson'].includes(String(user.role)))) return fail(401,'Authentication required');
    let lead;
    try { lead = await payload.findByID({collection:'central-leads',id:data.leadId,depth:0,user,overrideAccess:false}); }
    catch { return fail(404,'Lead unavailable'); }
    const connection = payload.db.connection;
    if (!connection?.db || !oid(String(user.id))) return fail(503,'Contact suppression unavailable');
    const objectId = (v:string) => new connection.base.Types.ObjectId(v);
    const fields = ['office','team','assignedSalesperson'] as const;
    const snapshot:Record<string,unknown> = {};
    for (const field of fields) {
      const value = relationshipId(lead[field]);
      if (value && !oid(value)) return fail(503,'Contact suppression unavailable');
      snapshot[field] = value ? objectId(value) : null;
    }
    const session = await connection.getClient().startSession();
    try {
      const result = await session.withTransaction(async () => {
        const now = new Date();
        const set:Record<string,unknown> = {updatedAt:now};
        for (const channel of data.channels as Channel[]) set[`contactSuppression.${channel}`] = 'suppressed';
        const updated = await connection.db!.collection('central-leads').updateOne({_id:objectId(data.leadId as string), ...snapshot},{$set:set,$unset:{nextFollowUpAt:''}},{session});
        if (updated.matchedCount !== 1) return false;
        await connection.db!.collection('crm-activities').insertOne({lead:objectId(data.leadId as string),...snapshot,actor:objectId(String(user.id)),event:'contact-suppressed',details:{kind:data.kind,channels:data.channels,genericFollowUpCleared:true,actorRole:user.role || 'super-admin'},createdAt:now,updatedAt:now},{session});
        return true;
      });
      if (!result) return fail(409,'Lead assignment changed. Refresh and try again.');
    } finally { await session.endSession(); }
    return Response.json({ok:true},{headers});
  } catch { return fail(503,'Contact suppression could not be recorded'); }
}
