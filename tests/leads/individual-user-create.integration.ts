import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { getPayload, ValidationError } from "payload";
import config from "../../payload.config";
import { globalRotation } from "../../lib/crm/global-rotation";
import { relationshipId } from "../../lib/crm/access";
import { generateImportMap } from "../../node_modules/payload/dist/bin/generateImportMap/index.js";

const target = new URL(process.env.MONGODB_URI || "");
assert.equal(target.hostname, "cluster0.zshxfui.mongodb.net");
assert.equal(target.pathname.slice(1), "omana-phase5-crm-stage-20261017a");
assert.equal(process.env.NOIDA_LOCAL_STAGING_MODE, "1");
await generateImportMap(await config, { log: false });
const payload = await getPayload({ config });
const db = payload.db.connection!.db!;
const objectId = (id: string) => new payload.db.connection!.base.Types.ObjectId(id);
assert.equal(db.databaseName, "omana-phase5-crm-stage-20261017a");
const run = randomUUID();
const ids: string[] = [];
const password = randomBytes(32).toString("base64url");
try {
  const admin = await payload.create({ collection: "users", overrideAccess: true, data: {
    name: "SYNTHETIC creation verifier", email: `individual-${run}-admin@example.invalid`, password,
    role: "super-admin", active: true, eligibleForAssignment: false,
  } });
  ids.push(String(admin.id));
  const input = { name: "SYNTHETIC individual", email: `individual-${run}@example.invalid`, password,
    role: "salesperson" as const, salespersonType: "individual" as const, reportingManager: admin.id,
    active: true, eligibleForAssignment: true, rotationOrder: 42 };
  const invalid = async (data: Record<string, unknown>, path: string) => {
    await assert.rejects(payload.create({ collection: "users", data: { ...input, ...data }, user: admin, overrideAccess: false }),
      (error: unknown) => error instanceof ValidationError && error.status === 400 && Boolean(error.data?.errors.some(item => item.path === path)));
  };
  await invalid({ mobile: "" }, "mobile");
  await invalid({ mobile: "123" }, "mobile");
  await invalid({ mobile: "9999999999", reportingManager: null }, "reportingManager");
  await invalid({ mobile: "9999999999", office: new mongoose.Types.ObjectId().toString() }, "salespersonType");
  const person = await payload.create({ collection: "users", data: { ...input, mobile: "9999999999" }, user: admin, overrideAccess: false });
  ids.push(String(person.id));
  assert.equal(person.office == null, true);
  assert.equal(person.team == null, true);
  assert.equal(relationshipId(person.reportingManager), String(admin.id));
  assert.equal(person.rotationOrder, 42);
  const login = await payload.login({ collection: "users", data: { email: person.email, password } });
  assert.ok(login.user);
  assert.equal(login.user.salespersonType, "individual");
  const cycle = globalRotation([{ id: String(person.id), salespersonType: person.salespersonType!, rotationOrder: person.rotationOrder! }]);
  assert.equal(cycle[0].id, String(person.id));
  await invalid({ email: `individual-${run}-denied@example.invalid`, mobile: "9999999998", reportingManager: person.id }, "reportingManager");
  console.log(JSON.stringify({ result: "PASS", validationErrors: 5, create: true, login: true, officeAndTeamAbsent: true,
    existingSuperAdminManager: true, rotationEligibility: true, importMapGenerated: true }));
} finally {
  await db.collection("users").deleteMany({ _id: { $in: ids.map(objectId) } });
  assert.equal(await db.collection("users").countDocuments({ _id: { $in: ids.map(objectId) } }), 0);
  await payload.destroy();
}
