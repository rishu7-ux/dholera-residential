import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

import connectDB from "../mongodb";
import { globalRotation, metaOfficeAssignment, metaPolicyAssignment } from "./global-rotation";
import { validateRoute, type FormRoute } from "./meta-dynamic-form-policy";

export type CentralLeadInput = {
  name: string;
  email?: string;
  phone: string;
  website: "omana-projects" | "dholera-residential" | "dholera-estate-1" | "dholera-estate-2" | "dholeraestates" | "dholeraindustrial";
  leadType: "enquiry" | "contact" | "google-ads" | "chatbot" | "meta-ads";
  source: string;
  project?: string;
  message?: string;
  budget?: string;
  page?: string;
  consent: boolean;
  idempotencyKey?: string;
  metaContactDedupe?: boolean;
  metaPhoneAliases?: string[];
  assignmentScope?: "meta-offices" | "meta-policy";
  metaRoute?: FormRoute;
  attribution?: Record<string, unknown>;
  legacyCollection?: string;
  legacyId?: string | number;
};

const GLOBAL_COUNTER_KEY = "crm-global-equal-distribution-v1";
const META_OFFICE_COUNTER_KEY = "crm-meta-office-equal-distribution-v1";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LEGACY_COLLECTIONS: Record<CentralLeadInput["website"], Partial<Record<CentralLeadInput["leadType"], string>>> = {
  "dholera-residential": { enquiry: "enquiries", contact: "contact-messages" },
  "dholera-estate-1": { enquiry: "estate1-enquiries", contact: "estate1-contact-messages" },
  "dholera-estate-2": { enquiry: "estate2-enquiries", contact: "estate2-contact-messages" },
  dholeraestates: { enquiry: "dholera-estates-enquiries", contact: "dholera-estates-contact-messages" },
  dholeraindustrial: { enquiry: "industrial-enquiries", contact: "industrial-contact-messages" },
  "omana-projects": { enquiry: "omana-enquiries", contact: "omana-contact-messages", "google-ads": "omana-google-ads-enquiries", chatbot: "omana-enquiries" },
};

export type LegacyLeadWrite = { collection: string; data: Record<string, unknown> };
type IngestResult = { id: string; duplicate: boolean; assigned: boolean; legacyId?: string };
type CrmDb = NonNullable<typeof mongoose.connection.db>;
type ExistingLead = { _id: unknown; assignedSalesperson?: unknown; legacyCollection?: unknown; legacyId?: unknown; [field: string]: unknown };

export class LeadReconciliationRequiredError extends Error {
  constructor(public readonly centralId: string, public readonly collection: string) {
    super("Central lead has no matching legacy record; manual reconciliation required");
    this.name = "LeadReconciliationRequiredError";
  }
}

export class LegacyReconciliationRequiredError extends Error {
  constructor(public readonly legacyId: string, public readonly collection: string, public readonly idempotencyKey: string | undefined) {
    super("Legacy lead has no matching central record; manual reconciliation required");
    this.name = "LegacyReconciliationRequiredError";
  }
}

export class LeadIdempotencyConflictError extends Error {
  constructor(public readonly centralId: string) {
    super("Idempotency key is already associated with a different lead submission");
    this.name = "LeadIdempotencyConflictError";
  }
}

function validateLegacyWrite(input: CentralLeadInput, legacy: LegacyLeadWrite) {
  if (!input.idempotencyKey || !UUID_PATTERN.test(input.idempotencyKey)) {
    throw new Error("Atomic legacy ingestion requires a valid idempotency key");
  }
  if (input.legacyCollection || input.legacyId) throw new Error("Atomic legacy ingestion cannot reuse a legacy link");
  if (LEGACY_COLLECTIONS[input.website]?.[input.leadType] !== legacy.collection) {
    throw new Error("Legacy collection does not match the website and lead type");
  }
  if (!legacy.data || Object.getPrototypeOf(legacy.data) !== Object.prototype) {
    throw new Error("Legacy data must be a plain object");
  }
  for (const field of ["_id", "id", "createdAt", "updatedAt", "legacyCollection", "legacyId", "assignmentSequence", "assignedSalesperson"]) {
    if (Object.hasOwn(legacy.data, field)) throw new Error(`Legacy data cannot set ${field}`);
  }
  if (legacy.data.consent === false || (legacy.data.idempotencyKey && legacy.data.idempotencyKey !== input.idempotencyKey)) {
    throw new Error("Legacy consent or idempotency key does not match the central lead");
  }
  if (legacy.data.status !== undefined && legacy.data.status !== "new") throw new Error("Atomic legacy lead must start as new");
}

async function existingResult(existing: ExistingLead, db: CrmDb, input: CentralLeadInput, legacy?: LegacyLeadWrite): Promise<IngestResult> {
  if (input.metaContactDedupe && existing.deletedAt) {
    throw new Error("Meta lead is in the Recycle Bin; Super Admin review required");
  }
  const result: IngestResult = { id: String(existing._id), duplicate: true, assigned: Boolean(existing.assignedSalesperson) };
  if (!legacy) return result;
  for (const field of ["name", "email", "phone", "website", "leadType", "source", "project"] as const) {
    if (String(existing[field] ?? "") !== String(input[field] ?? "")) throw new LeadIdempotencyConflictError(result.id);
  }
  const id = existing.legacyId;
  if (existing.legacyCollection !== legacy.collection || !id) {
    throw new LeadReconciliationRequiredError(result.id, legacy.collection);
  }
  const legacyId = String(id);
  const mongoId = /^[0-9a-f]{24}$/i.test(legacyId) ? new mongoose.Types.ObjectId(legacyId) : id;
  const matchingLegacy = await db.collection(legacy.collection).findOne({ _id: mongoId }, { projection: { _id: 1 } });
  if (!matchingLegacy) throw new LeadReconciliationRequiredError(result.id, legacy.collection);
  return { ...result, legacyId };
}

export async function assertAtomicIndexes(db: CrmDb) {
  const hasUnique = async (collection: string, fields: string[]) => {
    const indexes = await db.collection(collection).listIndexes().toArray();
    return indexes.some((index) => index.unique === true && !index.sparse && !index.partialFilterExpression &&
      Object.keys(index.key).length === fields.length &&
      fields.every((field) => index.key[field] === 1));
  };
  if (!await hasUnique("central-leads", ["idempotencyKey"])) {
    throw new Error("Atomic ingress requires the unique central idempotency index");
  }
  if (!await hasUnique("crm-assignment-counters", ["key", "office"])) {
    throw new Error("Atomic ingress requires the unique assignment-counter index");
  }
}

type IngestTestHooks = {
  /** Internal integration-test fault point. Never exposed by the HTTP APIs. */
  afterRotation?: () => void;
  beforeLegacyInsert?: () => void;
  beforeLeadInsert?: () => void;
  beforeActivityInsert?: () => void;
};

export async function ingestCentralLead(input: CentralLeadInput, testHooks: IngestTestHooks = {}) {
  return ingestCentralLeadInternal(input, testHooks);
}

/** Write the legacy lead, central lead, activities, and assignment advance in one MongoDB transaction. */
export async function ingestLeadWithLegacy(input: CentralLeadInput, legacy: LegacyLeadWrite, testHooks: IngestTestHooks = {}) {
  return ingestCentralLeadInternal(input, testHooks, legacy);
}

async function ingestCentralLeadInternal(input: CentralLeadInput, testHooks: IngestTestHooks, legacy?: LegacyLeadWrite): Promise<IngestResult> {
  if (input.consent !== true) throw new Error("CRM lead requires affirmative contact consent");
  if (input.assignmentScope === "meta-policy") {
    if (!input.metaRoute) throw new Error("Reviewed Meta office route required");
    validateRoute(input.metaRoute);
  }
  if (legacy) validateLegacyWrite(input, legacy);
  await connectDB();
  const db = mongoose.connection.db;
  if (!db) throw new Error("CRM database is unavailable");
  await assertAtomicIndexes(db);

  const idempotencyKey = input.idempotencyKey && UUID_PATTERN.test(input.idempotencyKey)
    ? input.idempotencyKey
    : randomUUID();
  const existing = await db.collection("central-leads").findOne({ idempotencyKey });
  if (existing) return existingResult(existing, db, input, legacy);

  // A concurrent first use can race while creating the new office counter.
  // Its unique-index collision aborts the whole transaction, so retry safely.
  for (let attempt = 0; attempt < 3; attempt++) {
    const session = await mongoose.connection.startSession();
    try {
    let result: IngestResult | undefined;
    await session.withTransaction(async () => {
      const duplicate = await db.collection("central-leads").findOne({ idempotencyKey }, { session });
      if (duplicate) {
        result = await existingResult(duplicate, db, input, legacy);
        return;
      }

      const now = new Date();
      if (input.metaContactDedupe) {
        // Serialize Meta contact checks even when the assignment pool is empty.
        // The guard and any duplicate decision share this transaction; website rotation is untouched.
        await db.collection("crm-assignment-counters").findOneAndUpdate(
          { key: "crm-meta-contact-dedupe-v1", office: null },
          { $inc: { sequence: 1 }, $setOnInsert: { createdAt: now } },
          { upsert: true, returnDocument: "after", session },
        );
        const contact = await db.collection("central-leads").findOne({ $or: [
          { phone: { $in: input.metaPhoneAliases || [input.phone] } }, ...(input.email ? [{ email: input.email.toLowerCase() }] : []),
        ] }, { session, projection: { _id: 1, assignedSalesperson: 1, deletedAt: 1 } });
        if (contact?.deletedAt) throw new Error("Meta contact is in the Recycle Bin; Super Admin review required");
        if (contact) { result = { id: String(contact._id), duplicate: true, assigned: Boolean(contact.assignedSalesperson) }; return; }
      }
      const legacyId = legacy ? new mongoose.Types.ObjectId() : undefined;
      if (legacy && legacyId) {
        testHooks.beforeLegacyInsert?.();
        await db.collection(legacy.collection).insertOne({
          _id: legacyId, ...Object.fromEntries(Object.entries(legacy.data).filter(([, value]) => value !== undefined)), status: "new",
          createdAt: now, updatedAt: now,
        }, { session });
      }

      const settings=await db.collection("crm-assignment-settings").findOne({key:"global"},{session,projection:{mode:1}});
      if(settings && !["automatic-equal","manual"].includes(String(settings.mode)))throw new Error("Invalid CRM assignment mode");
      const offices = await db.collection("crm-offices").find({active:true},{session}).toArray();
      const officeById = new Map(offices.map(item=>[String(item._id),item]));
      const teams = await db.collection("crm-teams").find({active:true,office:{$in:offices.map(item=>item._id)}},{session}).toArray();
      const teamById = new Map(teams.map(item=>[String(item._id),item]));
      const staff = await db.collection("users").find({role:"salesperson",active:true,eligibleForAssignment:true},{session}).toArray();
      const eligible=staff.filter(person=>{
        if(person.salespersonType==="individual")return !person.office && !person.team;
        const office=officeById.get(String(person.office||""));
        const team=teamById.get(String(person.team||""));
        return Boolean(office && team && String(team.office)===String(office._id) &&
          Array.isArray(team.salespeople) && team.salespeople.some((id:unknown)=>String(id)===String(person._id)));
      });
      const roster=eligible.map(person=>({id:String(person._id),officeId:person.office?String(person.office):undefined,
        officeCode:officeById.get(String(person.office||""))?.code,salespersonType:person.salespersonType,
        teamId:person.team?String(person.team):undefined,rotationOrder:person.rotationOrder,email:person.email}));
      const dynamicMeta=input.assignmentScope==="meta-policy"?input.metaRoute:undefined;
      const rotation=settings?.mode==="manual"?[]:input.assignmentScope==="meta-offices"||dynamicMeta?[]:globalRotation(roster);
      const metaReady=input.assignmentScope==="meta-offices"&&settings?.mode!=="manual"&&Boolean(metaOfficeAssignment(roster,1));
      const dynamicReady=Boolean(dynamicMeta&&settings?.mode!=="manual"&&metaPolicyAssignment(roster,dynamicMeta,1));
      if(input.assignmentScope==="meta-offices"&&!metaReady)throw new Error("Meta assignment requires automatic mode and eligible Noida and Ahmedabad office rosters");
      if(dynamicMeta&&!dynamicReady)throw new Error("Meta assignment requires automatic mode and eligible reviewed office rosters");
      const staffById=new Map(eligible.map(person=>[String(person._id),person]));
      let salesperson: typeof staff[number] | undefined;
      let sequence: number | undefined;
      if (rotation.length > 0 || metaReady || dynamicReady) {
        const counterOffice=dynamicMeta?.mode==='office'?new mongoose.Types.ObjectId(dynamicMeta.officeId):null;
        const counter = await db.collection("crm-assignment-counters").findOneAndUpdate(
          { key: dynamicMeta?'crm-meta-dynamic-office-v1':input.assignmentScope==="meta-offices"?META_OFFICE_COUNTER_KEY:GLOBAL_COUNTER_KEY, office: counterOffice },
          { $inc: { sequence: 1 }, $setOnInsert: { createdAt: new Date() }, $set: { updatedAt: new Date() } },
          { upsert: true, returnDocument: "after", session },
        );
        sequence = Number(counter?.sequence);
        if(!Number.isSafeInteger(sequence)||sequence<1)throw new Error("CRM global rotation is invalid");
        const chosen=dynamicReady&&dynamicMeta?metaPolicyAssignment(roster,dynamicMeta,sequence):metaReady?metaOfficeAssignment(roster,sequence):rotation[(sequence - 1) % rotation.length];
        salesperson = chosen?staffById.get(chosen.id):undefined;
        if((metaReady||dynamicReady)&&!salesperson)throw new Error("Meta office assignee unavailable");
      }
      const office=salesperson?.office?officeById.get(String(salesperson.office)):undefined;

      // Integration tests can inject a failure after the counter update and
      // before lead insertion to verify MongoDB rolls the entire unit back.
      testHooks.afterRotation?.();

      const leadId = new mongoose.Types.ObjectId();
      testHooks.beforeLeadInsert?.();
      await db.collection("central-leads").insertOne({
        _id: leadId,
        ...Object.fromEntries(Object.entries(input).filter(([key]) => key !== "metaContactDedupe" && key !== "metaPhoneAliases" && key !== "assignmentScope" && key !== "metaRoute")),
        legacyCollection: legacy?.collection ?? input.legacyCollection,
        legacyId: legacyId ? String(legacyId) : input.legacyId,
        idempotencyKey,
        consentRecordedAt: input.consent ? now : undefined,
        consentDisclosureVersion: input.consent ? `${input.website}:${input.source}:v1` : undefined,
        office: office?._id,
        team: salesperson?.team,
        assignedSalesperson: salesperson?._id,
        assignedAt: salesperson ? now : undefined,
        assignmentSequence: sequence,
        unassignedReason: salesperson ? undefined : settings?.mode==="manual"?"Manual assignment mode is enabled.":"No active eligible CRM salesperson is configured.",
        status: "new",
        createdAt: now,
        updatedAt: now,
      }, { session });

      testHooks.beforeActivityInsert?.();
      await db.collection("crm-activities").insertMany([
        {
          _id: new mongoose.Types.ObjectId(), lead: leadId, office: office?._id,
          assignedSalesperson: salesperson?._id, event: "created",
          details: { website: input.website, source: input.source }, createdAt: now, updatedAt: now,
        },
        ...(salesperson ? [{
          _id: new mongoose.Types.ObjectId(), lead: leadId, office: office?._id,
          assignedSalesperson: salesperson._id, event: "assigned",
          details: { sequence, mode: "automatic-round-robin" }, createdAt: now, updatedAt: now,
        }] : []),
      ], { session });
      result = { id: String(leadId), duplicate: false, assigned: Boolean(salesperson), ...(legacyId ? { legacyId: String(legacyId) } : {}) };
    });
    if (!result) throw new Error("CRM lead transaction did not complete");
    return result;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const duplicate = await db.collection("central-leads").findOne({ idempotencyKey });
        if (duplicate) return existingResult(duplicate, db, input, legacy);
        if (attempt < 2) continue;
      }
      throw error;
    } finally {
      // A cleanup failure must not turn a committed lead into a retryable HTTP error.
      try {
        await session.endSession();
      } catch {
        console.error("CRM session cleanup failed");
      }
    }
  }
  throw new Error("CRM lead transaction retries exhausted");
}
