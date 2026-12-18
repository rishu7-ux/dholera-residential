import { createHash } from "node:crypto";
import { z } from "zod";
import mongoose from "mongoose";
import { originalBrokerInviters } from "../brokers/attribution";

const sources = ["Event/Exhibition", "Site Visit", "Walk-in", "Personal Meeting", "Cold Calling", "Other", "Broker"] as const;
const projects = ["omana-projects", "dholera-residential", "dholera-estate-1", "dholera-estate-2", "dholeraestates", "dholeraindustrial"] as const;

export const manualLeadInputSchema = z.object({
  brokerId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(10).max(30),
  email: z.union([z.email().max(254), z.literal("")]).default(""),
  source: z.enum(sources),
  priority: z.enum(["hot", "warm", "cold", "junk", "eoi-done", "booking-done", "unclassified"]).default("unclassified"),
  eventName: z.string().trim().max(160).default(""),
  eventLocation: z.string().trim().max(160).default(""),
  project: z.enum(projects),
  budget: z.string().trim().max(100).default(""),
  nextFollowUpAt: z.union([z.iso.datetime({ offset: true }), z.literal("")]).default(""),
  requirements: z.string().trim().max(2000).default(""),
  notes: z.string().trim().max(2000).default(""),
  consent: z.literal(true),
  officeId: z.string(),
  salespersonId: z.string(),
}).strict();

export type ManualLeadScope = {
  officeId: string;
  teamId: string;
  salespeople: Array<{ id: string; name: string }>;
};

export function normalizedManualPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  const normalized = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (normalized.length < 10 || normalized.length > 15) throw new Error("Invalid mobile number");
  return normalized;
}

export const normalizedManualEmail = (value: string) => value.trim().toLowerCase();

export const manualLeadKey = (officeId: string, phone: string) =>
  createHash("sha256").update(`manual:${officeId}:${normalizedManualPhone(phone)}`).digest("hex");

export function authorizedManualAssignment(
  scopes: ManualLeadScope[],
  role: string | null | undefined,
  actorId: string,
  officeId: string,
  salespersonId: string,
): ManualLeadScope | undefined {
  if (role === "salesperson" && actorId !== salespersonId) return undefined;
  return scopes.find((scope) => scope.officeId === officeId &&
    scope.salespeople.some((person) => person.id === salespersonId));
}

export function duplicateManualContact(existing: { phone?: unknown; email?: unknown }, phone: string, email: string) {
  let existingPhone = "";
  try { existingPhone = normalizedManualPhone(String(existing.phone || "")); }
  catch { /* Older leads can contain incomplete mobile numbers. */ }
  return existingPhone === phone || Boolean(email && normalizedManualEmail(String(existing.email || "")) === email);
}

export class ManualLeadDuplicateError extends Error {}
export class ManualLeadScanError extends Error {}
export class ManualLeadBrokerError extends Error {}

export async function persistManualLead(
  db: NonNullable<typeof mongoose.connection.db>,
  client: mongoose.mongo.MongoClient,
  input: z.infer<typeof manualLeadInputSchema>,
  scope: ManualLeadScope,
  actorId: string,
  objectId: (value?: string) => mongoose.Types.ObjectId,
  actorRole?: string | null,
): Promise<string> {
  const phone = normalizedManualPhone(input.phone);
  const email = normalizedManualEmail(input.email);
  const individual=scope.officeId==="individual";
  const office = individual?null:objectId(scope.officeId);
  let scanned = 0;
  for await (const lead of db.collection("central-leads").find(individual?{assignedSalesperson:objectId(input.salespersonId)}:{ office }).project({ phone: 1, email: 1 }).limit(10_001)) {
    if (++scanned > 10_000) throw new ManualLeadScanError();
    if (duplicateManualContact(lead, phone, email)) throw new ManualLeadDuplicateError();
  }
  const followUp = input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : undefined;
  if (followUp && !Number.isFinite(followUp.getTime())) throw new Error("Invalid follow-up date");
  const now = new Date();
  const leadId = objectId();
  const team = individual?null:objectId(scope.teamId);
  const salesperson = objectId(input.salespersonId);
  const actor = objectId(actorId);
  if ((input.source === "Broker") !== Boolean(input.brokerId)) throw new ManualLeadBrokerError("Select a registered broker in an authorized office");
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      let brokerInvitedBy: mongoose.Types.ObjectId | undefined;
      if (input.source === "Broker") {
        const broker = await db.collection("crm-brokers").findOne({ _id: objectId(input.brokerId!), status: "registered", deletedAt:{$exists:false}, office, team }, { session });
        if (!broker) throw new ManualLeadBrokerError("Select a registered broker in your authorized office and team");
        if (individual && actorRole === "salesperson" && String(broker.assignedSalesperson) !== actorId) throw new ManualLeadBrokerError("Broker access denied");
        const original=(await originalBrokerInviters(db,[broker],session)).get(String(broker._id));
        if (!original) throw new ManualLeadBrokerError("Broker inviter attribution unavailable");
        if (actorRole === "salesperson" && original !== actorId) throw new ManualLeadBrokerError("Broker access denied");
        brokerInvitedBy=objectId(original);
        // Lock against concurrent deletion or reassignment. Linked lead and audit
        // are committed in the same transaction, so failed requests leave neither.
        const lock=await db.collection("crm-brokers").updateOne({_id:broker._id,revision:broker.revision,status:"registered",deletedAt:{$exists:false},office,team},{$inc:{revision:1}},{session});
        if(lock.modifiedCount!==1)throw new Error("Broker changed. Refresh before retrying.");
        await db.collection("crm-broker-activities").insertOne({broker:broker._id,office,team,actor,type:"lead-linked",details:{lead:String(leadId),invitedBy:String(original)},createdAt:now,updatedAt:now},{session});
      }
      if (await db.collection("central-leads").findOne({ idempotencyKey: manualLeadKey(individual?`individual:${input.salespersonId}`:scope.officeId, phone) }, { session, projection: { _id: 1 } })) {
        throw new ManualLeadDuplicateError();
      }
      await db.collection("central-leads").insertOne({
        _id: leadId, ...(input.brokerId ? { broker: objectId(input.brokerId), brokerInvitedBy } : {}), name: input.name, phone: input.phone.trim(), ...(email ? { email } : {}),
        website: "omana-projects", leadType: "manual", source: input.source, priority: input.priority, project: input.project,
        eventName: input.eventName, eventLocation: input.eventLocation,
        budget: input.budget, message: input.requirements, notes: input.notes,
        ...(followUp ? { nextFollowUpAt: followUp } : {}),
        consent: true, consentRecordedAt: now, consentDisclosureVersion: "manual-in-person-v1",
        idempotencyKey: manualLeadKey(individual?`individual:${input.salespersonId}`:scope.officeId, phone), office, team,
        assignedSalesperson: salesperson, assignedAt: now,
        createdBy: actor, status: "new", createdAt: now, updatedAt: now,
      }, { session });
      await db.collection("crm-activities").insertMany([
        { lead: leadId, office, team, assignedSalesperson: salesperson, actor, event: "created", details: { mode: "manual", source: input.source }, createdAt: now, updatedAt: now },
        { lead: leadId, office, team, assignedSalesperson: salesperson, actor, event: "assigned", details: { mode: "manual" }, createdAt: now, updatedAt: now },
        ...(followUp ? [{ lead: leadId, office, team, assignedSalesperson: salesperson, actor, event: "follow-up-scheduled", details: { from: null, to: followUp }, createdAt: now, updatedAt: now }] : []),
      ], { session });
      await db.collection("crm-assignment-notifications").insertOne({
        _id: leadId, lead: leadId, salesperson, source: "Manual entry", assignedAt: now,
        status: "queued", attempts: 0, createdAt: now, updatedAt: now,
      }, { session });
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new ManualLeadDuplicateError();
    throw error;
  } finally {
    await session.endSession();
  }
  return String(leadId);
}
