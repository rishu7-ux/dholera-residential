import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { prepareNoidaLocalStagingEnvironment } from '../../lib/noida-staging-runtime';
import { metaKey } from '../../lib/crm/meta-lead-input';

const uri = new URL(execFileSync('/usr/bin/security', [
  'find-generic-password', '-s', 'noida-crm-test-uri-20261119', '-w',
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim());
uri.searchParams.set('authSource', 'admin');
uri.searchParams.set('tls', 'true');
uri.searchParams.set('w', 'majority');
assert.equal(uri.hostname, 'cluster0.zshxfui.mongodb.net');
assert.equal(uri.pathname, '/omana-phase5-crm-stage-20261017a');
assert.equal(decodeURIComponent(uri.username), 'noida_stage_app');
Object.assign(process.env, prepareNoidaLocalStagingEnvironment({
  NOIDA_LOCAL_STAGING_MODE: '1', MONGODB_URI: uri.toString(),
  PAYLOAD_SECRET: randomBytes(48).toString('hex'), NOIDA_SMTP_DELIVERY_ENABLED: '0',
}));
Object.assign(process.env, {
  CRM_EMAIL_NOTIFICATIONS_ENABLED: '0', META_EXTERNAL_ENABLED: '0', META_SHEETS_ENABLED: '0',
  META_INTERNAL_TEST_INGEST: '1', BROKER_AUTO_DELETE_ENABLED: '0',
});

const { ingestInternalMetaLead } = await import('../../lib/crm/meta-internal');
const runId = BigInt(`0x${randomBytes(8).toString('hex')}`).toString().padStart(20, '0');
const fixtureIds: string[] = [];
let db: NonNullable<typeof mongoose.connection.db> | undefined;
try {
  await mongoose.connect(uri.toString(), { autoIndex: false });
  db = mongoose.connection.db;
  assert.ok(db);
  assert.equal(db.databaseName, 'omana-phase5-crm-stage-20261017a');
  const seen = new Set<string>();
  for (let index = 0; index < 16 && seen.size < 2; index++) {
    const externalLeadId = `9${runId}${String(index).padStart(2, '0')}`;
    const email = `${externalLeadId}@example.invalid`;
    const phone = `9${String(randomBytes(5).readUIntBE(0, 5) % 1_000_000_000).padStart(9, '0')}`;
    const key = metaKey(externalLeadId);
    assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: key }), 0);
    assert.equal(await db.collection('central-leads').countDocuments({ $or: [{ phone }, { email }] }), 0);
    const lead = {
      externalLeadId, name: 'SYNTHETIC NEW FORM DB TEST', phone, email,
      formId: '2513709082489017', consent: true,
      plotBudget: 'SYNTHETIC_BUDGET', visitPreference: 'SYNTHETIC_VISIT',
      purchaseTiming: 'SYNTHETIC_PURCHASE',
    };
    fixtureIds.push(externalLeadId);
    const first = await ingestInternalMetaLead(lead);
    assert.equal(first.duplicate, false);
    const stored: mongoose.mongo.WithId<mongoose.mongo.Document> | null =
      await db.collection('central-leads').findOne({ idempotencyKey: key, email });
    assert.ok(stored);
    assert.equal(stored.attribution.formId, lead.formId);
    assert.equal(stored.attribution.purchaseTiming, lead.purchaseTiming);
    assert.ok(stored.assignedSalesperson, 'Expected an eligible TEST salesperson');
    const office = await db.collection('crm-offices').findOne({ _id: stored.office }, { projection: { code: 1 } });
    assert.ok(office && (office.code === 'noida' || office.code === 'ahmedabad'));
    const actor: mongoose.mongo.WithId<mongoose.mongo.Document> | null =
      await db.collection('users').findOne({ _id: stored.assignedSalesperson },
        { projection: { office: 1, team: 1 } });
    assert.ok(actor);
    assert.equal(String(actor.office), String(stored.office));
    assert.equal(String(actor.team), String(stored.team));
    assert.equal(await db.collection('crm-activities').countDocuments({ lead: stored._id, event: 'assigned' }), 1);
    const beforeDuplicate: mongoose.mongo.WithId<mongoose.mongo.Document> | null =
      await db.collection('crm-assignment-counters').findOne(
        { key: 'crm-global-equal-distribution-v1' }, { projection: { sequence: 1 } });
    const duplicate = await ingestInternalMetaLead(lead);
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.id, String(stored._id));
    assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: key }), 1);
    const afterDuplicate: mongoose.mongo.WithId<mongoose.mongo.Document> | null =
      await db.collection('crm-assignment-counters').findOne(
        { key: 'crm-global-equal-distribution-v1' }, { projection: { sequence: 1 } });
    assert.equal(afterDuplicate?.sequence, beforeDuplicate?.sequence);
    seen.add(office.code);
  }
  assert.deepEqual([...seen].sort(), ['ahmedabad', 'noida']);
  console.log('PASS isolated TEST DB: new form attribution, one assignment per lead, duplicate protection, Noida and Ahmedabad office isolation');
} finally {
  if (db && fixtureIds.length) {
    const keys = fixtureIds.map(metaKey);
    const rows = await db.collection('central-leads').find({
      idempotencyKey: { $in: keys }, name: 'SYNTHETIC NEW FORM DB TEST',
    }, { projection: { _id: 1 } }).toArray();
    const ids = rows.map(row => row._id);
    if (ids.length) {
      await db.collection('crm-activities').deleteMany({ lead: { $in: ids } });
      await db.collection('central-leads').deleteMany({ _id: { $in: ids }, idempotencyKey: { $in: keys } });
    }
    assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: { $in: keys } }), 0);
    console.log('PASS exact synthetic fixture cleanup; TEST rotation position retained');
  }
  await mongoose.disconnect();
}
