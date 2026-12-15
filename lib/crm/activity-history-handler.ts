import { getPayload } from "payload";
import { assignedTeamScope, isSuperAdmin, relationshipId } from "./access";
import { activityChanges, historicalUpdateEvents } from "./activity-history";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization", "X-Content-Type-Options": "nosniff" };
const oid = (value: string) => /^[a-f\d]{24}$/i.test(value);
const updateMatch = { $or: [
  { event: "lead-updated" },
  { event: "assigned", "details.mode": "automatic-round-robin-backlog" },
  { event: { $in: [...historicalUpdateEvents] }, "details.supplementalTo": { $exists: false } },
] };
const visibleMatch = { "details.supplementalTo": { $exists: false } };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
const id = (value: unknown) => value == null ? "" : String(value);
type Actor = { id: string | number; role?: string | null; office?: string | number | { id?: string | number } | null; team?: string | number | { id?: string | number } | null; active?: boolean | null };

async function context(request: Request) {
  const { default: config } = await import("../../payload.config");
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!user || (user as Actor).active === false) return null;
  const actor = user as Actor;
  if (!isSuperAdmin(actor) && !["team-leader", "salesperson"].includes(String(actor.role))) return null;
  const connection = payload.db.connection;
  const db = connection?.db;
  if (!connection || !db) throw new Error("CRM database unavailable");
  const objectId = (value: string) => new connection.base.Types.ObjectId(value);
  return { payload, actor, db, objectId };
}

async function authorizedLead(state: NonNullable<Awaited<ReturnType<typeof context>>>, leadId: string) {
  if (!oid(leadId)) return null;
  try {
    return await state.payload.findByID({ collection: "central-leads", id: leadId, depth: 0,
      user: state.actor as never, overrideAccess: false });
  } catch { return null; }
}

async function actorNames({ db, objectId }: NonNullable<Awaited<ReturnType<typeof context>>>, rows: Record<string, unknown>[]) {
  const ids = [...new Set(rows.flatMap((row) => [id(row.actor), ...activityChanges(row)
    .filter((change) => change.field === "assignedSalesperson").flatMap((change) => [change.from || "", change.to || ""])]).filter(oid))]
    .map(objectId);
  const users = ids.length ? await db.collection("users").find({ _id: { $in: ids } })
    .project({ name: 1, role: 1 }).toArray() : [];
  return new Map(users.map((person) => [id(person._id), { name: String(person.name || "Team member"), role: String(person.role || "") }]));
}

function activityRow(row: Record<string, unknown>, people: Map<string, { name: string; role: string }>) {
  const details = row.details && typeof row.details === "object" ? row.details as Record<string, unknown> : {};
  const actor = people.get(id(row.actor));
  return { id: id(row._id), leadId: id(row.lead), event: String(row.event || "Activity"),
    ...(row.event === "contact-suppressed" ? {contactRequest:{kind:['objection','withdrawal'].includes(String(details.kind)) ? String(details.kind) : 'request',channels:Array.isArray(details.channels) ? details.channels.filter((c:unknown) => ['phone','email','whatsapp'].includes(String(c))) : []}} : {}),
    changes: activityChanges(row).map((change) => change.field === "assignedSalesperson"
      ? { ...change, from: change.from ? people.get(change.from)?.name || `User ${change.from}` : null,
        to: change.to ? people.get(change.to)?.name || `User ${change.to}` : null } : change),
    actor: actor?.name || (row.actor ? `User ${id(row.actor)}` : "System"),
    role: String(details.actorRole || (actor ? `${actor.role || "Unknown"} (current role)` : "system")),
    at: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || "") };
}

export function createActivityHistoryHandler(resolveContext: typeof context) {
  return async function GET(request: Request) {
  try {
    const state = await resolveContext(request);
    if (!state) return fail(401, "Authentication required");
    const url = new URL(request.url);
    const mode = url.searchParams.get("mode");
    if (mode === "counts") {
      const ids = [...new Set((url.searchParams.get("ids") || "").split(",").filter(Boolean))];
      if (ids.length > 8 || ids.some((value) => !oid(value))) return fail(400, "Invalid lead IDs");
      const leads = await Promise.all(ids.map((value) => authorizedLead(state, value)));
      const permitted = leads.filter((lead): lead is NonNullable<typeof lead> => Boolean(lead))
        .map((lead) => state.objectId(String(lead.id)));
      if (!permitted.length) return Response.json({ counts: {} }, { headers });
      const grouped = await state.db.collection("crm-activities").aggregate([
        { $match: { lead: { $in: permitted }, ...updateMatch } },
        { $group: { _id: "$lead", count: { $sum: 1 }, lastAt: { $max: "$createdAt" } } },
      ]).toArray();
      return Response.json({ counts: Object.fromEntries(grouped.map((row) => [id(row._id), {
        count: row.count, lastAt: row.lastAt instanceof Date ? row.lastAt.toISOString() : String(row.lastAt || ""),
      }])) }, { headers });
    }

    if (mode === "history") {
      const leadId = url.searchParams.get("lead") || "";
      const lead = await authorizedLead(state, leadId);
      if (!lead) return fail(404, "Lead history unavailable");
      const page = Number(url.searchParams.get("page") || "1");
      if (!Number.isSafeInteger(page) || page < 1 || page > Number.MAX_SAFE_INTEGER / 50) return fail(400, "Invalid page");
      const objectId = state.objectId(leadId);
      const collection = state.db.collection("crm-activities");
      const [total, updates, latest, rows, salesperson] = await Promise.all([
        collection.countDocuments({ lead: objectId, ...visibleMatch }),
        collection.countDocuments({ lead: objectId, ...updateMatch }),
        collection.findOne({ lead: objectId, ...updateMatch }, { sort: { createdAt: -1 }, projection: { createdAt: 1 } }),
        collection.find({ lead: objectId, ...visibleMatch }).sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * 50).limit(50).toArray(),
        oid(id(lead.assignedSalesperson)) ? state.db.collection("users").findOne(
          { _id: state.objectId(id(lead.assignedSalesperson)) }, { projection: { name: 1 } }) : null,
      ]);
      const people = await actorNames(state, rows);
      return Response.json({ lead: { id: leadId, name: lead.name || "Lead", phone: lead.phone || "",
        email: lead.email || "", project: lead.project || "", status: lead.priority || "unclassified",
        assignedSalesperson: salesperson?.name || (lead.assignedSalesperson ? `User ${id(lead.assignedSalesperson)}` : "Unassigned"),
        createdAt: lead.createdAt,
        lastUpdatedAt: latest?.createdAt || null, updateCount: updates },
      activities: rows.map((row) => activityRow(row, people)), page, total, hasMore: page * 50 < total }, { headers });
    }

    if (mode !== "recent") return fail(403, "Activity access denied");
    const officeCode = url.searchParams.get("office");
    if (!officeCode || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(officeCode)) return fail(400, "Invalid office");
    const individual = officeCode === "individual";
    const personId = individual ? (state.actor.role === "salesperson" && (state.actor as Actor & { salespersonType?: string }).salespersonType === "individual"
      ? String(state.actor.id) : url.searchParams.get("person") || "") : "";
    if (individual) {
      if (!oid(personId) || (!isSuperAdmin(state.actor) && personId !== String(state.actor.id))) return fail(403, "Individual activity denied");
      const person = await state.db.collection("users").findOne({ _id: state.objectId(personId), role: "salesperson", salespersonType: "individual", active: true }, { projection: { _id: 1 } });
      if (!person) return fail(403, "Individual activity denied");
    } else if (state.actor.role === "salesperson") return fail(403, "Activity access denied");
    const offices = individual ? null : await state.payload.find({ collection: "crm-offices", where: { and: [
      { code: { equals: officeCode } }, { active: { equals: true } },
    ] }, user: state.actor as never, overrideAccess: false, depth: 0, limit: 2 });
    if (!individual && offices?.totalDocs !== 1) return fail(403, "CRM office access denied");
    const officeId = individual ? "" : String(offices!.docs[0].id);
    if (!individual && !isSuperAdmin(state.actor) && relationshipId(state.actor.office) !== officeId) return fail(403, "CRM office access denied");
    const scope = !individual && state.actor.role === "team-leader" ? await assignedTeamScope(state.actor as never, state.payload) : null;
    if (state.actor.role === "team-leader" && !scope) return fail(403, "CRM team access denied");
    const teamFilter = url.searchParams.get("team") || "";
    if (teamFilter && (individual || !isSuperAdmin(state.actor) || !oid(teamFilter))) return fail(403, "Team filter denied");
    if (teamFilter && !(await state.db.collection("crm-teams").findOne({
      _id: state.objectId(teamFilter), office: state.objectId(officeId),
    }, { projection: { _id: 1 } }))) return fail(403, "Team filter denied");
    const actorFilter = url.searchParams.get("actor") || "";
    if (actorFilter && !oid(actorFilter)) return fail(400, "Invalid salesperson filter");
    const type = url.searchParams.get("type") || "all";
    if (!["all", "status", "notes", "follow-up", "assignment", "customer"].includes(type)) return fail(400, "Invalid activity type");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date());
    const date = url.searchParams.get("date") || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return fail(400, "Invalid date");
    const [year, month, day] = date.split("-").map(Number);
    if (new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) !== date) return fail(400, "Invalid date");
    const start = new Date(`${date}T00:00:00+05:30`);
    const end = new Date(start.getTime() + 86_400_000);
    const page = Number(url.searchParams.get("page") || "1");
    if (!Number.isSafeInteger(page) || page < 1 || page > Number.MAX_SAFE_INTEGER / 20) return fail(400, "Invalid page");
    const match = { ...(individual ? {} : { office: state.objectId(officeId) }), ...updateMatch,
      createdAt: { $gte: start, $lt: end }, ...(actorFilter ? { actor: state.objectId(actorFilter) } : {}) };
    const pipeline = [
      { $match: match },
      { $lookup: { from: "central-leads", localField: "lead", foreignField: "_id", as: "currentLead" } },
      { $unwind: "$currentLead" },
      { $match: { ...(individual ? { "currentLead.assignedSalesperson": state.objectId(personId) } : { "currentLead.office": state.objectId(officeId) }),
        ...(scope ? { "currentLead.team": state.objectId(scope.teamId) } : {}),
        ...(teamFilter ? { "currentLead.team": state.objectId(teamFilter) } : {}) } },
    ];
    const fieldTypes: Record<string, string[]> = {
      status: ["status", "priority"], notes: ["notes"], "follow-up": ["nextFollowUpAt"],
      assignment: ["assignedSalesperson", "office", "team"], customer: ["name", "phone", "email", "project", "message", "budget", "source", "eventName", "eventLocation", "consent", "lastContactedAt"],
    };
    const legacyFields: Record<string, string> = { "status-changed": "status", "priority-changed": "priority",
      "note-added": "notes", "follow-up-scheduled": "nextFollowUpAt", reassigned: "assignedSalesperson",
      assigned: "assignedSalesperson" };
    const facets = await state.db.collection("crm-activities").aggregate([
      ...pipeline,
      { $addFields: { changeFields: { $cond: [ { $eq: ["$event", "lead-updated"] },
        { $ifNull: ["$details.changes.field", []] },
        { $switch: { branches: Object.entries(legacyFields).map(([event, field]) => ({
          case: { $eq: ["$event", event] }, then: [field],
        })), default: [] } },
      ] } } },
      { $facet: {
        summary: [{ $group: { _id: null, leads: { $addToSet: "$lead" }, updates: { $sum: 1 },
          statusChanges: { $sum: { $cond: [{ $gt: [{ $size: { $setIntersection: ["$changeFields", ["status", "priority"]] } }, 0] }, 1, 0] } },
          notesUpdates: { $sum: { $cond: [{ $in: ["notes", "$changeFields"] }, 1, 0] } },
        } }, { $project: { uniqueLeads: { $size: "$leads" }, updates: 1, statusChanges: 1, notesUpdates: 1 } }],
        rows: [...(type === "all" ? [] : [{ $match: { changeFields: { $in: fieldTypes[type] } } }]),
          { $sort: { createdAt: -1, _id: -1 } }, { $skip: (page - 1) * 20 }, { $limit: 20 }],
        total: [...(type === "all" ? [] : [{ $match: { changeFields: { $in: fieldTypes[type] } } }]), { $count: "count" }],
      } },
    ]).toArray();
    const result = facets[0] || {};
    const rows = result.rows || [];
    const summary = result.summary?.[0] || { uniqueLeads: 0, updates: 0, statusChanges: 0, notesUpdates: 0 };
    const total = Number(result.total?.[0]?.count || 0);
    const people = await actorNames(state, rows);
    const includeOptions = url.searchParams.get("options") === "1";
    const [teams, staff] = await Promise.all([
      includeOptions && isSuperAdmin(state.actor) && !individual ? state.db.collection("crm-teams").find({
        office: state.objectId(officeId),
      }).project({ name: 1, active: 1 }).toArray() : Promise.resolve([]),
      includeOptions ? state.db.collection("users").find({ role: "salesperson", ...(individual ? { _id: state.objectId(personId) } : { office: state.objectId(officeId) }),
        ...(scope ? { team: state.objectId(scope.teamId) } : {}),
      }).project({ name: 1 }).toArray() : Promise.resolve([]),
    ]);
    return Response.json({ summary,
      ...(includeOptions ? { teams: teams.map((team) => ({ id: id(team._id), name: `${String(team.name || "Team")}${team.active === false ? " (inactive)" : ""}` })),
        staff: staff.map((person) => ({ id: id(person._id), name: String(person.name || "Salesperson") })) } : {}),
      activities: rows.map((row: Record<string, unknown>) => ({ ...activityRow(row, people),
      leadName: String((row.currentLead as { name?: unknown }).name || "Lead"),
      project: String((row.currentLead as { project?: unknown }).project || ""),
    })), page, total, hasMore: page * 20 < total }, { headers });
  } catch {
    return fail(503, "CRM activity unavailable");
  }
  };
}

export const getCrmActivityHistory = createActivityHistoryHandler(context);
