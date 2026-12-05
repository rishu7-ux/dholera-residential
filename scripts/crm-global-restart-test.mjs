import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { prepareNoidaLocalStagingEnvironment, resolveNoidaStagingMongoUri } from "../lib/noida-staging-runtime.ts";

if (process.argv.includes("--child")) {
  resolveNoidaStagingMongoUri(process.env);
  const { ingestCentralLead } = await import("../lib/crm/ingest.ts");
  const mongoose = (await import("mongoose")).default;
  try {
    await ingestCentralLead({ name: "SYNTHETIC CRM RESTART TEST", phone: "9999999988", website: "omana-projects",
      leadType: "enquiry", source: "synthetic-crm-restart", consent: true, idempotencyKey: process.env.CRM_RESTART_IDEMPOTENCY_KEY });
  } finally { await mongoose.disconnect(); }
} else {
  const target = new URL(execFileSync("/usr/bin/security", ["find-generic-password", "-s", "noida-crm-test-uri-20261119", "-w"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim());
  target.searchParams.set("authSource", "admin"); target.searchParams.set("w", "majority"); target.searchParams.set("tls", "true");
  const env = prepareNoidaLocalStagingEnvironment({ ...process.env, NOIDA_LOCAL_STAGING_MODE: "1", MONGODB_URI: target.toString(),
    PAYLOAD_SECRET: randomBytes(48).toString("hex"), NOIDA_SMTP_DELIVERY_ENABLED: "0", CRM_EMAIL_NOTIFICATIONS_ENABLED: "0" });
  const mongoose = (await import("mongoose")).default;
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15_000 });
  const db = mongoose.connection.db;
  assert.ok(db);
  assert.equal(db.databaseName, "omana-phase5-crm-stage-20261017a");
  assert.equal(target.hostname, "cluster0.zshxfui.mongodb.net");
  const counterRef = { key: "crm-global-equal-distribution-v1", office: null };
  const before = await db.collection("crm-assignment-counters").findOne(counterRef);
  const keys = [randomUUID(), randomUUID()];
  let committed = 0;
  try {
    for (const key of keys) {
      const child = spawnSync(process.execPath, ["--import", "tsx", fileURLToPath(import.meta.url), "--child"], {
        cwd: process.cwd(), env: { ...env, CRM_RESTART_IDEMPOTENCY_KEY: key }, encoding: "utf8", timeout: 60_000,
      });
      if (child.status !== 0) throw new Error(`TEST restart phase failed (${child.status ?? "timeout"})`);
      committed++;
    }
    const leads = await db.collection("central-leads").find({ idempotencyKey: { $in: keys } }).sort({ assignmentSequence: 1 }).toArray();
    assert.equal(leads.length, 2);
    assert.deepEqual(leads.map(lead => lead.assignmentSequence),
      [Number(before?.sequence || 0) + 1, Number(before?.sequence || 0) + 2]);
    assert.ok(leads.every(lead => lead.assignedSalesperson));
    assert.equal((await db.collection("crm-assignment-counters").findOne(counterRef))?.sequence, Number(before?.sequence || 0) + 2);
    console.log(JSON.stringify({ result: "PASS", separateProcesses: 2, persistentSequence: true, syntheticOnly: true }));
  } finally {
    const leads = await db.collection("central-leads").find({ idempotencyKey: { $in: keys } }).project({ _id: 1 }).toArray();
    const ids = leads.map(lead => lead._id);
    if (ids.length) {
      await db.collection("crm-activities").deleteMany({ lead: { $in: ids } });
      await db.collection("central-leads").deleteMany({ _id: { $in: ids } });
    }
    const current = await db.collection("crm-assignment-counters").findOne(counterRef);
    if (committed && current?.sequence === Number(before?.sequence || 0) + committed) {
      if (before) await db.collection("crm-assignment-counters").replaceOne({ _id: current._id, sequence: current.sequence }, before);
      else await db.collection("crm-assignment-counters").deleteOne({ _id: current._id, sequence: current.sequence });
    } else if (committed) throw new Error("TEST counter changed outside this fixture; manual review required");
    await mongoose.disconnect();
  }
}
