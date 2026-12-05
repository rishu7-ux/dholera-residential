import mongoose from "mongoose";
import { getPayload } from "payload";

import config from "../../../../payload.config";
import { isSuperAdmin, relationshipId } from "../../../../lib/crm/access";
import { authorizedManualAssignment, ManualLeadBrokerError, ManualLeadDuplicateError, ManualLeadScanError, manualLeadInputSchema, normalizedManualPhone, persistManualLead } from "../../../../lib/crm/manual-lead-policy";
import { brokerDeploymentMode } from "../../../../lib/brokers/deployment-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const id = (value: unknown) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

type Actor = { id: string | number; role?: string | null; office?: string | number | { id?: string | number } | null; team?: string | number | { id?: string | number } | null; salespersonType?:string|null; active?: boolean | null };
type Db = NonNullable<typeof mongoose.connection.db>;
type Person = { _id: mongoose.Types.ObjectId; name?: string; office?: unknown; team?: unknown; active?: boolean; eligibleForAssignment?: boolean; role?: string };

async function availableScopes(db: Db, actor: Actor, objectId: (value: string) => mongoose.Types.ObjectId) {
  const admin = isSuperAdmin(actor);
  const actorOffice = relationshipId(actor.office);
  const actorTeam = relationshipId(actor.team);
  if (actor.active === false) return [];
  if(actor.role==="salesperson" && actor.salespersonType==="individual"){
    const person=await db.collection<Person>("users").findOne({_id:objectId(String(actor.id)),role:"salesperson",salespersonType:"individual",active:true});
    return person?[{officeId:"individual",officeName:"Individual Salespersons",teamId:"",salespeople:[{id:String(person._id),name:person.name||"Salesperson"}]}]:[];
  }
  if(!admin && (!id(actorOffice)||!id(actorTeam)))return [];
  const offices = await db.collection("crm-offices").find({
    active: true,
    ...(admin ? {} : { _id: objectId(actorOffice) }),
  }).project({ _id: 1, name: 1, code: 1 }).toArray();
  const result: Array<{ officeId: string; officeName: string; teamId: string; salespeople: Array<{ id: string; name: string }> }> = [];
  for (const office of offices) {
    const team = await db.collection("crm-teams").findOne({
      office: office._id, active: true,
      ...(admin ? {} : { _id: objectId(actorTeam) }),
      ...(actor.role === "team-leader" ? { teamLeader: objectId(String(actor.id)) } : {}),
    }, { projection: { _id: 1, salespeople: 1 } });
    if (!team) continue;
    const members = (Array.isArray(team.salespeople) ? team.salespeople : []).map(String);
    const people = await db.collection<Person>("users").find({
      _id: { $in: members.filter(id).map(objectId) },
      role: "salesperson", active: true, eligibleForAssignment: true,
      office: office._id, team: team._id,
    }).project({ _id: 1, name: 1 }).toArray();
    const eligible = people.filter((person) => members.includes(String(person._id)))
      .map((person) => ({ id: String(person._id), name: person.name || "Salesperson" }));
    if (actor.role === "salesperson") {
      if (!eligible.some((person) => person.id === String(actor.id)) || relationshipId(actor.office) !== String(office._id) || relationshipId(actor.team) !== String(team._id)) continue;
      result.push({ officeId: String(office._id), officeName: String(office.name || office.code), teamId: String(team._id), salespeople: eligible.filter((person) => person.id === String(actor.id)) });
    } else {
      result.push({ officeId: String(office._id), officeName: String(office.name || office.code), teamId: String(team._id), salespeople: eligible });
    }
  }
  if(admin){
    const people=await db.collection<Person>("users").find({role:"salesperson",salespersonType:"individual",active:true}).project({_id:1,name:1}).toArray();
    if(people.length)result.push({officeId:"individual",officeName:"Individual Salespersons",teamId:"",salespeople:people.map(person=>({id:String(person._id),name:person.name||"Salesperson"}))});
  }
  return result;
}

async function context(request: Request) {
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!user) return null;
  const actor = user as Actor;
  if (!isSuperAdmin(actor) && !["team-leader", "salesperson"].includes(String(actor.role))) return null;
  const connection = payload.db.connection;
  const db = connection?.db;
  if (!db) throw new Error("CRM database unavailable");
  const objectId = (value?: string) => new connection.base.Types.ObjectId(value) as unknown as mongoose.Types.ObjectId;
  return { db, client: connection.getClient(), objectId, actor };
}

export async function GET(request: Request) {
  try {
    const state = await context(request);
    if (!state) return Response.json({ error: "Authentication required" }, { status: 401, headers });
    return Response.json({ offices: await availableScopes(state.db, state.actor, state.objectId) }, { headers });
  } catch {
    return Response.json({ error: "Manual lead form unavailable" }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "Same-origin request required" }, { status: 403, headers });
  }
  try {
    const state = await context(request);
    if (!state) return Response.json({ error: "Authentication required" }, { status: 401, headers });
    const raw = await request.text();
    if (raw.length > 12_000) return Response.json({ error: "Form too large" }, { status: 413, headers });
    let json: unknown;
    try { json = JSON.parse(raw); }
    catch { return Response.json({ error: "Invalid form data" }, { status: 400, headers }); }
    const parsed = manualLeadInputSchema.safeParse(json);
    if (!parsed.success) return Response.json({ error: "Check the required lead fields and consent" }, { status: 400, headers });
    const input = parsed.data;
    if (input.source === "Broker" && !brokerDeploymentMode(process.env)) return Response.json({ error: "Broker lead entry is unavailable" }, { status: 403, headers });
    try { normalizedManualPhone(input.phone); }
    catch { return Response.json({ error: "Invalid mobile number" }, { status: 400, headers }); }
    const scopes = await availableScopes(state.db, state.actor, state.objectId);
    const scope = authorizedManualAssignment(scopes, state.actor.role, String(state.actor.id), input.officeId, input.salespersonId);
    if (!scope) {
      return Response.json({ error: "CRM assignment denied" }, { status: 403, headers });
    }
    let leadId: string;
    try {
      leadId = await persistManualLead(state.db, state.client, input, scope, String(state.actor.id), state.objectId, state.actor.role);
    } catch (error) {
      if (error instanceof ManualLeadDuplicateError) {
        return Response.json({ error: "A lead with this phone number or email already exists for this office. Check your lead list before trying again." }, { status: 409, headers });
      }
      if (error instanceof ManualLeadScanError) return Response.json({ error: "Duplicate check unavailable" }, { status: 503, headers });
      if (error instanceof ManualLeadBrokerError) return Response.json({ error: error.message }, { status: 403, headers });
      throw error;
    }
    return Response.json({ id: leadId }, { status: 201, headers });
  } catch {
    return Response.json({ error: "Manual lead could not be saved" }, { status: 503, headers });
  }
}
