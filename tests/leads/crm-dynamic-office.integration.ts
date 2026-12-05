import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { ingestCentralLead, assertAtomicIndexes } from "../../lib/crm/ingest";
import { globalRotation } from "../../lib/crm/global-rotation";

// The launcher supplies the existing Keychain credential through the approved
// loopback TEST identity guard. This file never selects a database by itself.
const expectedDatabase = "omana-phase5-crm-stage-20261017a";
const expectedHost = "cluster0.zshxfui.mongodb.net";
const target = new URL(process.env.MONGODB_URI || "");
assert.equal(target.hostname, expectedHost);
assert.equal(target.pathname.slice(1), expectedDatabase);
assert.equal(process.env.NOIDA_LOCAL_STAGING_MODE, "1");
assert.equal(process.env.NOIDA_SMTP_DELIVERY_ENABLED, "0");
assert.notEqual(process.env.CRM_EMAIL_NOTIFICATIONS_ENABLED, "1");
await mongoose.connect(target.toString(), { serverSelectionTimeoutMS: 15_000 });
const db = mongoose.connection.db;
assert.ok(db);
assert.equal(db.databaseName, expectedDatabase);
await assertAtomicIndexes(db);

const marker = `crm-dynamic-${randomUUID()}`;
const officeId = new mongoose.Types.ObjectId();
const teamId = new mongoose.Types.ObjectId();
const leaderId = new mongoose.Types.ObjectId();
const officePersonIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
const individualIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
const fixtureIds = [leaderId, ...officePersonIds, ...individualIds];
const code = `synthetic-${randomUUID().slice(0, 12)}`;
const noida = await db.collection("crm-offices").findOne({ code: "noida", active: true });
assert.ok(noida);
const counterRef = { key: "crm-global-equal-distribution-v1", office: noida._id };
const originalCounter = await db.collection("crm-assignment-counters").findOne(counterRef);
const keys: string[] = [];
let committed = 0;
let manualSettingId: mongoose.Types.ObjectId | null = null;
const assignmentCount = process.env.CRM_DYNAMIC_COUNT === "500" ? 500 : 20;

try {
  await db.collection("crm-offices").insertOne({ _id: officeId, code, name: marker, active: true, createdAt: new Date(), updatedAt: new Date() });
  await db.collection("users").insertOne({ _id: leaderId, name: `${marker} leader`, email: `${marker}-leader@example.invalid`, role: "team-leader", office: officeId, active: true });
  await db.collection("crm-teams").insertOne({ _id: teamId, name: marker, office: officeId, teamLeader: leaderId, salespeople: officePersonIds, active: true });
  await db.collection("users").insertMany([
    ...officePersonIds.map((id, index) => ({ _id: id, name: `${marker} office ${index}`, email: `${marker}-office-${index}@example.invalid`, role: "salesperson", office: officeId, team: teamId, active: true, eligibleForAssignment: true, rotationOrder: index + 1 })),
    ...individualIds.map((id, index) => ({ _id: id, name: `${marker} individual ${index}`, email: `${marker}-individual-${index}@example.invalid`, role: "salesperson", salespersonType: "individual", active: true, eligibleForAssignment: true, rotationOrder: index + 1 })),
  ]);

  const offices = await db.collection("crm-offices").find({ active: true }).toArray();
  const teams = await db.collection("crm-teams").find({ active: true }).toArray();
  const people = await db.collection("users").find({ role: "salesperson", active: true, eligibleForAssignment: true }).toArray();
  const officeById = new Map(offices.map(item => [String(item._id), item]));
  const teamById = new Map(teams.map(item => [String(item._id), item]));
  const eligible = people.filter(person => {
    if (person.salespersonType === "individual") return !person.office && !person.team;
    const office = officeById.get(String(person.office || ""));
    const team = teamById.get(String(person.team || ""));
    return Boolean(office && team && String(team.office) === String(office._id) && team.salespeople?.some((id:unknown) => String(id) === String(person._id)));
  });
  const cycle = globalRotation(eligible.map(person => ({ id: String(person._id), officeId: person.office ? String(person.office) : undefined,
    officeCode: officeById.get(String(person.office || ""))?.code, teamId: person.team ? String(person.team) : undefined,
    salespersonType: person.salespersonType, rotationOrder: person.rotationOrder, email: person.email })));
  assert.equal(cycle.length, eligible.length);
  assert.equal(new Set(cycle.map(person => person.id)).size, eligible.length);
  assert.ok(cycle.some(person => person.officeCode === code));
  assert.ok(cycle.some(person => person.salespersonType === "individual"));

  const base = { name: marker, phone: "9999999999", website: "omana-projects" as const,
    leadType: "enquiry" as const, source: marker, consent: true };
  const startingSequence = Number(originalCounter?.sequence || 0);
  for (let index = 0; index < assignmentCount; index++) {
    const idempotencyKey = randomUUID(); keys.push(idempotencyKey);
    const result = await ingestCentralLead({ ...base, idempotencyKey });
    assert.equal(result.duplicate, false);
    const saved: Record<string, unknown> | null = await db.collection("central-leads").findOne({ _id: new mongoose.Types.ObjectId(result.id) });
    assert.ok(saved);
    const person = cycle[(startingSequence + index) % cycle.length];
    assert.equal(String(saved.assignedSalesperson), person.id);
    assert.equal(saved.office ? String(saved.office) : "", person.officeId || "");
    committed++;
    if (assignmentCount === 500 && committed % 100 === 0) console.log(JSON.stringify({ syntheticAssignmentsVerified: committed }));
  }
  const concurrentKeys = [randomUUID(), randomUUID()];
  keys.push(...concurrentKeys);
  const concurrent = await Promise.all(concurrentKeys.map(idempotencyKey => ingestCentralLead({ ...base, idempotencyKey })));
  assert.equal(new Set(concurrent.map(result => result.id)).size, 2);
  const concurrentLeads = await db.collection("central-leads").find({ idempotencyKey: { $in: concurrentKeys } }).toArray();
  assert.deepEqual(concurrentLeads.map(lead => String(lead.assignedSalesperson)).sort(),
    [cycle[(startingSequence + assignmentCount) % cycle.length].id, cycle[(startingSequence + assignmentCount + 1) % cycle.length].id].sort());
  committed += 2;
  const retryKey = keys[0];
  const retried = await ingestCentralLead({ ...base, idempotencyKey: retryKey });
  assert.equal(retried.duplicate, true);
  const afterRetry = await db.collection("crm-assignment-counters").findOne(counterRef);
  assert.equal(afterRetry?.sequence, startingSequence + committed);

  const failureKey = randomUUID(); keys.push(failureKey);
  await assert.rejects(ingestCentralLead({ ...base, idempotencyKey: failureKey }, { afterRotation: () => { throw new Error("synthetic rollback"); } }));
  assert.equal(await db.collection("central-leads").countDocuments({ idempotencyKey: failureKey }), 0);
  const afterFailure = await db.collection("crm-assignment-counters").findOne(counterRef);
  assert.equal(afterFailure?.sequence, startingSequence + committed);
  const existingSetting = await db.collection("crm-assignment-settings").findOne({ key: "global" });
  if (!existingSetting) {
    manualSettingId = new mongoose.Types.ObjectId();
    await db.collection("crm-assignment-settings").insertOne({ _id: manualSettingId, key: "global", mode: "manual", createdAt: new Date(), updatedAt: new Date() });
    const manualKey = randomUUID(); keys.push(manualKey);
    const manual = await ingestCentralLead({ ...base, idempotencyKey: manualKey });
    assert.equal(manual.assigned, false);
    const manualLead = await db.collection("central-leads").findOne({ _id: new mongoose.Types.ObjectId(manual.id) });
    assert.equal(manualLead?.assignedSalesperson == null, true);
    assert.equal((await db.collection("crm-assignment-counters").findOne(counterRef))?.sequence, startingSequence + committed);
    await db.collection("crm-assignment-settings").deleteOne({ _id: manualSettingId, mode: "manual" });
    manualSettingId = null;
  }
  console.log(JSON.stringify({ result: "PASS", database: expectedDatabase, syntheticOffice: true,
    syntheticIndividualSalespeople: 2, assignedAndScoped: committed, duplicateDoesNotAdvance: true, failedTransactionDoesNotAdvance: true,
    manualModeDoesNotAdvance: !existingSetting }));
} finally {
  const leads = await db.collection("central-leads").find({ idempotencyKey: { $in: keys } }).project({ _id: 1 }).toArray();
  const leadIds = leads.map(item => item._id);
  if (leadIds.length) {
    await db.collection("crm-activities").deleteMany({ lead: { $in: leadIds } });
    await db.collection("central-leads").deleteMany({ _id: { $in: leadIds } });
  }
  await db.collection("users").deleteMany({ _id: { $in: fixtureIds } });
  if (manualSettingId) await db.collection("crm-assignment-settings").deleteOne({ _id: manualSettingId, mode: "manual" });
  await db.collection("crm-teams").deleteOne({ _id: teamId });
  await db.collection("crm-offices").deleteOne({ _id: officeId });
  const current = await db.collection("crm-assignment-counters").findOne(counterRef);
  if (committed && current?.sequence === Number(originalCounter?.sequence || 0) + committed) {
    if (originalCounter) await db.collection("crm-assignment-counters").replaceOne({ _id: current._id, sequence: current.sequence }, originalCounter);
    else await db.collection("crm-assignment-counters").deleteOne({ _id: current._id, sequence: current.sequence });
  } else if (committed) throw new Error("TEST counter changed outside this fixture; manual review required");
  assert.equal(await db.collection("central-leads").countDocuments({ idempotencyKey: { $in: keys } }), 0);
  assert.equal(await db.collection("users").countDocuments({ _id: { $in: fixtureIds } }), 0);
  await mongoose.disconnect();
}
