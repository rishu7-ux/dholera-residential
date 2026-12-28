import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { approvedContactNotice } from '../../lib/crm/meta-sheets-consent';
import { normalizeFormMetadata } from '../../lib/crm/meta-dynamic-form-policy';
import { approvedForm, approveReviewedForm, disableReviewedForm, recordDiscoveredForm } from '../../lib/crm/meta-form-registry';
import { dynamicMetaNotices, reviewDynamicNotice, retrieveDynamicMetaLead } from '../../lib/crm/meta-dynamic-flow';
import { enqueueMetaNotices, processMetaInbox } from '../../lib/crm/meta-inbox';
import { metaKey } from '../../lib/crm/meta-lead-input';
import { validMetaSignature } from '../../lib/crm/meta-webhook';

const uri = new URL(execFileSync('/usr/bin/security', [
  'find-generic-password', '-s', 'noida-crm-test-uri-20261119', '-w',
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim());
uri.searchParams.set('authSource', 'admin'); uri.searchParams.set('tls', 'true'); uri.searchParams.set('w', 'majority');
assert.equal(uri.hostname, 'cluster0.zshxfui.mongodb.net');
assert.equal(uri.pathname, '/omana-phase5-crm-stage-20261017a');
const epoch = Date.now(), suffix = randomBytes(5).readUIntBE(0, 5).toString().padStart(12, '0');
const pageId = `9${suffix}`, formA = `8${suffix}`, formB = `7${suffix}`, changedForm = `6${suffix}`;
const leadId = `5${suffix}`, rejectedId = `4${suffix}`, recycledId = `3${suffix}`;
const phone = `9${randomBytes(5).readUIntBE(0, 5).toString().padStart(9, '0')}`;
const start = new Date(epoch - 60_000), end = new Date(epoch + 8 * 60_000), created = new Date(epoch);
Object.assign(process.env, {
  VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_PROJECT_ID: 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',
  NOIDA_STAGING_MODE: '1', NOIDA_STAGING_PROJECT_ID: 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',
  MONGODB_URI: uri.toString(), NOIDA_SMTP_DELIVERY_ENABLED: '0', CRM_EMAIL_NOTIFICATIONS_ENABLED: '0',
  META_CRM_EMAIL_NOTIFICATIONS_ENABLED: '0', META_POLLING_ENABLED: '0', META_EXTERNAL_ENABLED: '1',
  META_DYNAMIC_FORMS_ENABLED: '1', META_TEST_ONLY: '1', META_TEST_INGESTION_ENABLED: '1',
  META_TEST_NOT_BEFORE: start.toISOString(),
  META_TEST_ADMISSION_EXPIRES_AT: end.toISOString(), META_PAGE_ID: pageId,
  META_PAGE_ACCESS_TOKEN: 'synthetic-test-token', META_APP_SECRET: 'synthetic-test-secret', META_GRAPH_API_VERSION: 'v27.0',
  BROKER_AUTO_DELETE_ENABLED: '0', META_INTERNAL_TEST_INGEST: '1',
});
const { ingestVerifiedMetaLead } = await import('../../lib/crm/meta-internal');
const client = new mongoose.mongo.MongoClient(uri.toString());
const noticeHash = createHash('sha256').update(approvedContactNotice).digest('hex');
const rawForm = (id: string, changed = false) => ({ id, page_id: pageId, name: `Synthetic ${id}`, status: 'ACTIVE',
  privacy_policy_url: 'https://omanaprojects.com/privacy-policy', phone_otp_verification_type: 'OTP_REQUIRED',
  questions: [
    { key: 'full_name', label: 'Full name', type: 'FULL_NAME' },
    { key: 'phone_number', label: 'Phone', type: 'PHONE' },
    { key: 'email', label: 'Email', type: 'EMAIL' },
    { key: 'budget', label: 'Budget', type: 'CUSTOM', options: [{ key: 'budget_low', value: 'Synthetic budget' }] },
    { key: 'consent', label: changed ? `${approvedContactNotice} Changed` : approvedContactNotice,
      type: 'CUSTOM', options: [{ key: 'yes', value: 'Yes, I agree' }, { key: 'no', value: 'No, I do not agree' }] },
  ] });
const rawLead = { id: leadId, form_id: formB, created_time: created.toISOString(), campaign_id: '10101',
  campaign_name: 'Synthetic campaign', adset_id: '20202', adset_name: 'Synthetic ad set',
  ad_id: '30303', ad_name: 'Synthetic ad', field_data: [
    { name: 'full_name', values: ['SYNTHETIC DYNAMIC META TEST'] }, { name: 'phone_number', values: [phone] },
    { name: 'email', values: [`meta-${suffix}@example.invalid`] }, { name: 'budget', values: ['budget_low'] },
    { name: 'consent', values: ['yes'] },
  ] };
const fetcher = (async (input: URL | RequestInfo) => {
  const url = new URL(String(input)), id = url.pathname.split('/').at(-1);
  if (url.hostname !== 'graph.facebook.com') throw Error('Unexpected host');
  if (id === 'test_leads' && url.pathname.includes(`/${formB}/`)) return Response.json({ data: [{ id: leadId }] });
  if (id === 'test_leads' && url.pathname.includes(`/${changedForm}/`)) return Response.json({ data: [{ id: rejectedId }] });
  if (id === formB) return Response.json(rawForm(formB));
  if (id === changedForm) return Response.json(rawForm(changedForm, true));
  if (id === leadId) return Response.json(rawLead);
  if (id === rejectedId) return Response.json({ id: rejectedId, form_id: changedForm, created_time: created.toISOString() });
  throw Error('Unexpected synthetic Graph request');
}) as typeof fetch;

await client.connect();
const db = client.db();
assert.equal(db.databaseName, 'omana-phase5-crm-stage-20261017a');
const queueId = `${pageId}:${leadId}`, rejectedQueueId = `${pageId}:${rejectedId}`;
let createdLead: mongoose.mongo.WithId<mongoose.mongo.Document> | null = null;
try {
  const offices = await db.collection('crm-offices').find({ code: { $in: ['noida', 'ahmedabad'] }, active: true }).toArray();
  assert.equal(offices.length, 2, 'TEST Noida and Ahmedabad office IDs required');
  const officeIds = ['noida', 'ahmedabad'].map(code => String(offices.find(o => o.code === code)!._id));
  const route = { mode: 'balanced-offices' as const, officeIds };
  const snapshotA = normalizeFormMetadata(rawForm(formA), pageId);
  const pending = await recordDiscoveredForm(db, snapshotA);
  assert.equal(pending.status, 'pending-review');
  const policy = await approveReviewedForm(db, { startSession: async () => client.startSession() }, { pageId, formId: formA, revision: pending.revision,
    noticeSha256: noticeHash, disclosureVersion: 'SYNTHETIC-REVIEW-1', route,
    mapping: { name: 'full_name', phone: 'phone_number', email: 'email', budget: 'budget',
      consent: 'consent', affirmative: 'yes', negative: 'no' } }, new mongoose.Types.ObjectId().toHexString());
  assert.equal(policy.status, 'approved');
  created.setTime(Date.now() + 1000);
  rawLead.created_time = created.toISOString();
  const snapshotB = normalizeFormMetadata(rawForm(formB), pageId);
  assert.equal((await recordDiscoveredForm(db, snapshotB)).status, 'auto-approved');
  assert.ok(await approvedForm(db, pageId, formB));
  assert.equal((await recordDiscoveredForm(db, normalizeFormMetadata(rawForm(changedForm, true), pageId))).status, 'pending-review');

  const event = (formId: string, id: string) => ({ object: 'page', entry: [{ id: pageId,
    time: Math.floor(created.getTime() / 1000) + 1, changes: [{ field: 'leadgen', value: {
      page_id: pageId, form_id: formId, leadgen_id: id, created_time: Math.floor(created.getTime() / 1000),
    } }] }] });
  const blocked = dynamicMetaNotices(event(changedForm, rejectedId), pageId)[0]!;
  assert.equal(await reviewDynamicNotice(db, blocked, process.env, fetcher), false);
  assert.equal(await db.collection<{ _id: string }>('crm-meta-form-quarantine').countDocuments({ _id: rejectedQueueId }), 1);
  assert.equal(await db.collection<{ _id: string }>('crm-meta-webhook-inbox').countDocuments({ _id: rejectedQueueId }), 0);

  const body = Buffer.from(JSON.stringify(event(formB, leadId)));
  const sig = `sha256=${createHmac('sha256', process.env.META_APP_SECRET!).update(body).digest('hex')}`;
  assert.equal(validMetaSignature(body, sig, process.env.META_APP_SECRET!), true);
  const admitted = dynamicMetaNotices(JSON.parse(body.toString()), pageId)[0]!;
  assert.equal(await reviewDynamicNotice(db, admitted, process.env, fetcher), true);
  await retrieveDynamicMetaLead(leadId, pageId, formB, admitted.providerCreatedAt, db, process.env, fetcher);
  const counter = () => db.collection('crm-assignment-counters').findOne({ key: 'crm-meta-dynamic-office-v1', office: null });
  const before = Number((await counter())?.sequence || 0);
  await enqueueMetaNotices(db, [admitted]);
  const result = await processMetaInbox(db, (id, page, job) => {
    assert.ok(job?.formId && job.providerCreatedAt);
    return retrieveDynamicMetaLead(id, page, job.formId, job.providerCreatedAt, db, process.env, fetcher);
  }, ingestVerifiedMetaLead, 1, [queueId]);
  assert.equal(result.completed, 1);
  createdLead = await db.collection('central-leads').findOne({ idempotencyKey: metaKey(leadId) });
  assert.ok(createdLead && createdLead.assignedSalesperson && createdLead.office && createdLead.team);
  assert.ok(officeIds.includes(String(createdLead.office)));
  assert.equal(createdLead.attribution.formId, formB);
  assert.equal(createdLead.attribution.campaignId, '10101');
  assert.equal(createdLead.attribution.adSetId, '20202');
  assert.equal(createdLead.attribution.adId, '30303');
  assert.equal(createdLead.attribution.consentEvidence.question.answer, 'yes');
  assert.equal(Number((await counter())?.sequence), before + 1);
  const replay = await processMetaInbox(db, () => { throw Error('Replay retrieval forbidden'); }, ingestVerifiedMetaLead, 1, [queueId]);
  assert.equal(replay.processed, 0);
  assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: metaKey(leadId) }), 1);
  assert.equal(Number((await counter())?.sequence), before + 1);
  await db.collection('central-leads').updateOne({ _id: createdLead._id }, { $set: { deletedAt: new Date(), deletedReason: 'synthetic recycle test' } });
  const recycled = await ingestVerifiedMetaLead({ externalLeadId: recycledId, formId: formB,
    name: 'SYNTHETIC RECYCLE REPLAY', phone, consent: true, formPolicyRoute: route });
  assert.equal(recycled.duplicate, true);
  assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: metaKey(recycledId) }), 0);
  assert.equal(Number((await counter())?.sequence), before + 1);
  const activeA = await db.collection('crm-meta-forms').findOne({ pageId, formId: formA });
  assert.ok(activeA);
  await disableReviewedForm(db, { startSession: async () => client.startSession() },
    { pageId, formId: formA, revision: Number(activeA.revision) }, new mongoose.Types.ObjectId().toHexString());
  assert.equal(await approvedForm(db, pageId, formA), null);
  assert.equal(await approvedForm(db, pageId, formB), null, 'disabled template must block auto-approved forms');
  const paused = await db.collection('crm-meta-forms').findOne({ pageId, formId: formA });
  assert.ok(paused);
  await approveReviewedForm(db, { startSession: async () => client.startSession() }, { pageId, formId: formA,
    revision: Number(paused.revision), noticeSha256: noticeHash, disclosureVersion: 'SYNTHETIC-REVIEW-2', route,
    mapping: { name: 'full_name', phone: 'phone_number', email: 'email', budget: 'budget',
      consent: 'consent', affirmative: 'yes', negative: 'no' } }, new mongoose.Types.ObjectId().toHexString());
  assert.ok(await approvedForm(db, pageId, formA));
  assert.equal((await recordDiscoveredForm(db, normalizeFormMetadata(rawForm(formB, true), pageId))).status, 'pending-review');
  assert.equal(await approvedForm(db, pageId, formB), null, 'editing an approved form revokes its policy');
  console.log('PASS synthetic dynamic registry, quarantine, signed-event parsing, exact-ID mapping, assignment, replay, Recycle Bin guard');
} finally {
  if (createdLead) {
    await db.collection('crm-activities').deleteMany({ lead: createdLead._id });
    await db.collection('central-leads').deleteOne({ _id: createdLead._id, idempotencyKey: metaKey(leadId),
      name: 'SYNTHETIC DYNAMIC META TEST' });
  }
  await db.collection<{ _id: string }>('crm-meta-webhook-inbox').deleteOne({ _id: queueId });
  await db.collection<{ _id: string }>('crm-meta-form-quarantine').deleteOne({ _id: rejectedQueueId });
  await db.collection('crm-meta-forms').deleteMany({ pageId, formId: { $in: [formA, formB, changedForm] } });
  await db.collection<{ _id: string }>('crm-meta-form-templates').deleteOne({ _id: `${pageId}:${normalizeFormMetadata(rawForm(formA), pageId).fingerprint}` });
  await db.collection('crm-meta-form-review-audit').deleteMany({ pageId, formId: { $in: [formA, formB, changedForm] } });
  await client.close(); await mongoose.disconnect();
  process.env.META_TEST_INGESTION_ENABLED = '0';
  console.log('PASS exact synthetic TEST record cleanup; TEST admission disabled in this process');
}
