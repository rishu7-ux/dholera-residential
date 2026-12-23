import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { prepareNoidaLocalStagingEnvironment } from '../../lib/noida-staging-runtime';
import { metaKey } from '../../lib/crm/meta-lead-input';
import { enqueueMetaNotices, processMetaInbox } from '../../lib/crm/meta-inbox';
import { prepareAssignmentActivityJob } from '../../lib/crm/email-notification-worker';

const uri = new URL(execFileSync('/usr/bin/security', [
  'find-generic-password', '-s', 'noida-crm-test-uri-20261119', '-w',
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim());
uri.searchParams.set('authSource', 'admin');
uri.searchParams.set('tls', 'true');
uri.searchParams.set('w', 'majority');
assert.equal(uri.hostname, 'cluster0.zshxfui.mongodb.net');
assert.equal(uri.pathname, '/omana-phase5-crm-stage-20261017a');
Object.assign(process.env, prepareNoidaLocalStagingEnvironment({
  NOIDA_LOCAL_STAGING_MODE: '1', MONGODB_URI: uri.toString(),
  PAYLOAD_SECRET: randomBytes(48).toString('hex'), NOIDA_SMTP_DELIVERY_ENABLED: '0',
}));
Object.assign(process.env, { CRM_EMAIL_NOTIFICATIONS_ENABLED: '0', META_EXTERNAL_ENABLED: '0',
  META_INTERNAL_TEST_INGEST: '1', BROKER_AUTO_DELETE_ENABLED: '0',
  META_CRM_EMAIL_NOTIFICATIONS_ENABLED: '0' });

const { ingestInternalMetaLead } = await import('../../lib/crm/meta-internal');
const pageId = `999${Date.now()}`;
const externalLeadId = `8${randomBytes(7).readUIntBE(0, 6).toString().padStart(14, '0')}`;
const queueId = `${pageId}:${externalLeadId}`;
const key = metaKey(externalLeadId);
const lead = { externalLeadId, formId: '2513709082489017',
  name: 'SYNTHETIC META WORKER TEST', phone: `9${randomBytes(5).readUIntBE(0, 5).toString().padStart(9, '0')}`,
  consent: true, plotBudget: 'SYNTHETIC', visitPreference: 'SYNTHETIC', purchaseTiming: 'SYNTHETIC' };
const client = new mongoose.mongo.MongoClient(uri.toString());
let db: mongoose.mongo.Db | undefined;
try {
  await client.connect(); db = client.db();
  assert.equal(db.databaseName, 'omana-phase5-crm-stage-20261017a');
  assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: key }), 0);
  assert.equal(await db.collection('central-leads').countDocuments({ phone: lead.phone }), 0);
  const counter = () => db!.collection('crm-assignment-counters').findOne({
    key: 'crm-meta-office-equal-distribution-v1', office: null,
  }, { projection: { sequence: 1 } });
  const before = Number((await counter())?.sequence || 0);
  await Promise.all(Array.from({ length: 3 }, () => enqueueMetaNotices(db!, [{ pageId, leadId: externalLeadId }])));
  assert.equal(await db.collection<{_id:string}>('crm-meta-webhook-inbox').countDocuments({ _id: queueId }), 1);
  let calls = 0;
  const retrieve = async () => { calls++; if (calls === 1) throw Error('synthetic transient error'); return lead; };
  const first = await processMetaInbox(db, retrieve, ingestInternalMetaLead, 1, [queueId]);
  assert.equal(first.retried, 1);
  assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: key }), 0);
  await db.collection<{_id:string;state:string}>('crm-meta-webhook-inbox').updateOne({ _id: queueId, state: 'queued' },
    { $set: { nextAttemptAt: new Date(0) } });
  const [a, b] = await Promise.all([
    processMetaInbox(db, retrieve, ingestInternalMetaLead, 1, [queueId]),
    processMetaInbox(db, retrieve, ingestInternalMetaLead, 1, [queueId]),
  ]);
  assert.equal(a.completed + b.completed, 1);
  assert.equal(calls, 2);
  const stored = await db.collection('central-leads').findOne({ idempotencyKey: key });
  assert.ok(stored && stored.consent === true && stored.leadType === 'meta-ads');
  assert.ok(stored.office && stored.team && stored.assignedSalesperson);
  assert.equal(Number((await counter())?.sequence), before + 1);
  assert.equal(await db.collection('crm-activities').countDocuments({ lead: stored._id, event: 'assigned' }), 1);
  const activity = await db.collection('crm-activities').findOne({ lead: stored._id, event: 'assigned' });
  assert.ok(activity);
  await prepareAssignmentActivityJob(db as never, activity);
  assert.equal(await db.collection('crm-assignment-notifications').countDocuments({ _id: stored._id }), 0);
  await enqueueMetaNotices(db, [{ pageId, leadId: externalLeadId }]);
  const replay = await processMetaInbox(db, retrieve, ingestInternalMetaLead, 1, [queueId]);
  assert.equal(replay.processed, 0);
  assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: key }), 1);
  assert.equal(Number((await counter())?.sequence), before + 1);
  console.log('PASS isolated TEST queue retry, concurrent lease, one lead, one assignment, Meta mail gate, replay');
} finally {
  if (db) {
    const stored = await db.collection('central-leads').findOne({ idempotencyKey: key,
      name: 'SYNTHETIC META WORKER TEST' }, { projection: { _id: 1 } });
    if (stored) {
      await db.collection('crm-activities').deleteMany({ lead: stored._id });
      await db.collection('central-leads').deleteOne({ _id: stored._id, idempotencyKey: key });
    }
    await db.collection<{_id:string}>('crm-meta-webhook-inbox').deleteOne({ _id: queueId });
    assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: key }), 0);
    assert.equal(await db.collection<{_id:string}>('crm-meta-webhook-inbox').countDocuments({ _id: queueId }), 0);
  }
  await client.close();
  await mongoose.disconnect();
  process.env.META_INTERNAL_TEST_INGEST = '0';
  console.log('PASS exact synthetic TEST fixture cleanup; temporary local admission closed');
}
