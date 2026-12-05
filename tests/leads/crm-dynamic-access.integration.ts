import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";

const target = new URL(process.env.MONGODB_URI || "");
assert.equal(target.hostname, "cluster0.zshxfui.mongodb.net");
assert.equal(target.pathname.slice(1), "omana-phase5-crm-stage-20261017a");
assert.equal(process.env.NOIDA_LOCAL_STAGING_MODE, "1");
await mongoose.connect(target.toString(), { serverSelectionTimeoutMS: 15_000 });
const db = mongoose.connection.db;
assert.ok(db);
assert.equal(db.databaseName, "omana-phase5-crm-stage-20261017a");
const { getPayload } = await import("payload");
const { default: config } = await import("../../payload.config");
const payload = await getPayload({ config });

const marker = `crm-access-${randomUUID()}`;
const password = randomBytes(36).toString("base64url");
const userIds: string[] = [];
const leadIds: mongoose.Types.ObjectId[] = [];
let officeId = "";
let teamId = "";
try {
  const admin = await payload.create({ collection: "users", overrideAccess: true,
    data: { email: `${marker}-admin@example.invalid`, password, name: `${marker} admin`, role: "super-admin", active: true, eligibleForAssignment: false } });
  userIds.push(String(admin.id));
  const adminLogin = await payload.login({ collection: "users", data: { email: admin.email, password } });
  assert.equal(adminLogin.user?.role, "super-admin");
  const office = await payload.create({ collection: "crm-offices", overrideAccess: false, user: adminLogin.user,
    data: { name: marker, code: `office-${randomUUID().slice(0, 12)}`, active: true } });
  officeId = String(office.id);
  const leader = await payload.create({ collection: "users", overrideAccess: false, user: adminLogin.user,
    data: { email: `${marker}-leader@example.invalid`, password, name: `${marker} leader`, role: "team-leader", office: officeId, active: true, eligibleForAssignment: false } });
  userIds.push(String(leader.id));
  const officePerson = await payload.create({ collection: "users", overrideAccess: false, user: adminLogin.user,
    data: { email: `${marker}-office@example.invalid`, password, name: `${marker} office person`, role: "salesperson", salespersonType: "office", office: officeId, active: true, eligibleForAssignment: false } });
  userIds.push(String(officePerson.id));
  const team = await payload.create({ collection: "crm-teams", overrideAccess: false, user: adminLogin.user,
    data: { name: marker, office: officeId, teamLeader: leader.id, salespeople: [String(officePerson.id)], active: true } });
  teamId = String(team.id);
  await payload.update({ collection: "users", id: String(leader.id), data: { team: teamId }, user: adminLogin.user, overrideAccess: false });
  await payload.update({ collection: "users", id: String(officePerson.id), data: { team: teamId }, user: adminLogin.user, overrideAccess: false });
  const individuals = [];
  for (let index = 0; index < 2; index++) {
    const person = await payload.create({ collection: "users", overrideAccess: false, user: adminLogin.user,
      data: { email: `${marker}-individual-${index}@example.invalid`, password, name: `${marker} individual ${index}`,
        mobile: `90000000${String(index).padStart(2, "0")}`, salespersonType: "individual", reportingManager: admin.id,
        role: "salesperson", active: true, eligibleForAssignment: true } });
    userIds.push(String(person.id));
    individuals.push(person);
  }
  const [leaderLogin, officeLogin, individualLogin] = await Promise.all([
    payload.login({ collection: "users", data: { email: leader.email, password } }),
    payload.login({ collection: "users", data: { email: officePerson.email, password } }),
    payload.login({ collection: "users", data: { email: individuals[0].email, password } }),
  ]);
  assert.equal(leaderLogin.user?.role, "team-leader");
  assert.equal(officeLogin.user?.role, "salesperson");
  assert.equal((individualLogin.user as typeof individualLogin.user & { salespersonType?: string })?.salespersonType, "individual");
  const officeLead = new mongoose.Types.ObjectId();
  const individualLead = new mongoose.Types.ObjectId();
  leadIds.push(officeLead, individualLead);
  await db.collection("central-leads").insertMany([
    { _id: officeLead, name: marker, phone: "9999999999", website: "omana-projects", leadType: "manual", source: marker,
      consent: true, idempotencyKey: randomUUID(), office: new mongoose.Types.ObjectId(officeId), team: new mongoose.Types.ObjectId(teamId),
      assignedSalesperson: new mongoose.Types.ObjectId(String(officePerson.id)), status: "new", createdAt: new Date(), updatedAt: new Date() },
    { _id: individualLead, name: marker, phone: "9999999998", website: "omana-projects", leadType: "manual", source: marker,
      consent: true, idempotencyKey: randomUUID(), assignedSalesperson: new mongoose.Types.ObjectId(String(individuals[0].id)),
      status: "new", createdAt: new Date(), updatedAt: new Date() },
  ]);
  await db.collection("crm-activities").insertMany([
    { lead: officeLead, office: new mongoose.Types.ObjectId(officeId), team: new mongoose.Types.ObjectId(teamId),
      actor: new mongoose.Types.ObjectId(String(officePerson.id)), event: "lead-updated",
      details: { changes: [{ field: "notes", from: null, to: "Synthetic office update" }] }, createdAt: new Date(), updatedAt: new Date() },
    { lead: individualLead, actor: new mongoose.Types.ObjectId(String(individuals[0].id)), event: "lead-updated",
      details: { changes: [{ field: "notes", from: null, to: "Synthetic individual update" }] }, createdAt: new Date(), updatedAt: new Date() },
  ]);
  const scoped = async (user: NonNullable<typeof adminLogin.user>) => payload.find({ collection: "central-leads", user,
    overrideAccess: false, where: { source: { equals: marker } }, depth: 0, limit: 10 });
  assert.equal((await scoped(adminLogin.user!)).totalDocs, 2);
  assert.deepEqual((await scoped(leaderLogin.user!)).docs.map(item => String(item.id)), [String(officeLead)]);
  assert.deepEqual((await scoped(officeLogin.user!)).docs.map(item => String(item.id)), [String(officeLead)]);
  assert.deepEqual((await scoped(individualLogin.user!)).docs.map(item => String(item.id)), [String(individualLead)]);
  const otherIndividual = await payload.login({ collection: "users", data: { email: individuals[1].email, password } });
  assert.equal((await scoped(otherIndividual.user!)).totalDocs, 0);
  await assert.rejects(payload.find({ collection: "crm-offices", user: individualLogin.user!, overrideAccess: false,
    where: { id: { equals: officeId } }, limit: 1 }), { status: 403 });
  const { getCrmActivityHistory } = await import("../../lib/crm/activity-history-handler");
  const recent = async (token:string, officeCode:string, personId?:string) => {
    const params = new URLSearchParams({mode:"recent",office:officeCode});
    if(personId)params.set("person",personId);
    return getCrmActivityHistory(new Request(`https://test.invalid/api/crm/activity-history?${params}`,{
      headers:{Authorization:`JWT ${token}`},
    }));
  };
  const [leaderRecent, individualRecent, adminIndividualRecent, deniedRecent] = await Promise.all([
    recent(leaderLogin.token!,office.code),
    recent(individualLogin.token!,"individual"),
    recent(adminLogin.token!,"individual",String(individuals[0].id)),
    recent(leaderLogin.token!,"noida"),
  ]);
  assert.equal(leaderRecent.status,200);
  assert.equal(individualRecent.status,200);
  assert.equal(adminIndividualRecent.status,200);
  assert.equal(deniedRecent.status,403);
  for(const response of [leaderRecent,individualRecent,adminIndividualRecent]){
    const data=await response.json() as {summary:{uniqueLeads:number;updates:number}};
    assert.equal(data.summary.uniqueLeads,1);
    assert.equal(data.summary.updates,1);
  }
  const { GET: manualOptions } = await import("../../app/api/crm/manual-leads/route");
  const optionsResponse = await manualOptions(new Request("https://test.invalid/api/crm/manual-leads",{
    headers:{Authorization:`JWT ${individualLogin.token!}`},
  }));
  assert.equal(optionsResponse.status,200);
  const options = await optionsResponse.json() as {offices:{officeId:string;salespeople:{id:string}[]}[]};
  assert.deepEqual(options.offices.map(item=>item.officeId),["individual"]);
  assert.deepEqual(options.offices[0].salespeople.map(item=>item.id),[String(individuals[0].id)]);
  const {manualLeadInputSchema,persistManualLead}=await import("../../lib/crm/manual-lead-policy");
  const manualInput=manualLeadInputSchema.parse({name:marker,phone:"9999999997",source:"Walk-in",project:"omana-projects",
    consent:true,officeId:"individual",salespersonId:String(individuals[0].id)});
  const manualId=await persistManualLead(db,mongoose.connection.getClient(),manualInput,
    {officeId:"individual",teamId:"",salespeople:[{id:String(individuals[0].id),name:individuals[0].name||"Individual"}]},
    String(individuals[0].id),(value?:string)=>new mongoose.Types.ObjectId(value),"salesperson");
  leadIds.push(new mongoose.Types.ObjectId(manualId));
  const manualLead=await db.collection("central-leads").findOne({_id:new mongoose.Types.ObjectId(manualId)});
  assert.equal(String(manualLead?.assignedSalesperson),String(individuals[0].id));
  assert.equal(manualLead?.office == null,true);
  assert.equal(manualLead?.team == null,true);
  console.log(JSON.stringify({ result: "PASS", authenticatedRoles: 4, syntheticOffice: true,
    individualDashboards: 2, leadIsolation: true, crossOfficeDenied: true, recentActivityScoped: true,
    individualManualAssignment:true }));
} finally {
  if (leadIds.length) await db.collection("crm-activities").deleteMany({ lead: { $in: leadIds } });
  if (leadIds.length) await db.collection("crm-assignment-notifications").deleteMany({ lead: { $in: leadIds } });
  if (leadIds.length) await db.collection("central-leads").deleteMany({ _id: { $in: leadIds } });
  if (teamId) await db.collection("crm-teams").deleteOne({ _id: new mongoose.Types.ObjectId(teamId) });
  if (officeId) await db.collection("crm-offices").deleteOne({ _id: new mongoose.Types.ObjectId(officeId) });
  if (userIds.length) await db.collection("users").deleteMany({ _id: { $in: userIds.map(id => new mongoose.Types.ObjectId(id)) } });
  assert.equal(await db.collection("central-leads").countDocuments({ _id: { $in: leadIds } }), 0);
  await payload.destroy();
  await mongoose.disconnect();
}
