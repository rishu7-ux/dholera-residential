import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { metaQueueWorkerEnabled } from '../../lib/crm/meta-worker-gate';
import { activeEmailLeadFilter, metaLeadEmailAllowed } from '../../lib/crm/meta-notification-gate';
import { dispatchOneAssignmentNotification } from '../../lib/crm/assignment-notification';
import { dispatchOneCrmEmailJob, prepareAssignmentActivityJob } from '../../lib/crm/email-notification-worker';
import { createMetaRuntimeIdentityHandler } from '../../lib/crm/meta-runtime-identity';

const project = 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A';
const stageUri = 'mongodb+srv://noida_stage_app:synthetic-password@cluster0.zshxfui.mongodb.net/omana-phase5-crm-stage-20261017a?authSource=admin&tls=true';
const testStart = Date.parse('2026-12-23T09:00:00.000Z');
const preview = {
  VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_PROJECT_ID: project,
  NOIDA_STAGING_MODE: '1', NOIDA_STAGING_PROJECT_ID: project,
  NOIDA_SMTP_DELIVERY_ENABLED: '0', CRM_EMAIL_NOTIFICATIONS_ENABLED: '0',
  MONGODB_URI: stageUri, META_EXTERNAL_ENABLED: '1', META_QUEUE_WORKER_ENABLED: '1',
  META_TEST_INGESTION_ENABLED: '1', META_TEST_ONLY: '1',
  META_TEST_ADMISSION_FORM_ID: '2513709082489017',
  META_TEST_NOT_BEFORE: '2026-12-23T09:00:00.000Z',
  META_TEST_ADMISSION_EXPIRES_AT: '2026-12-23T09:10:00.000Z',
};

test('queue schedule fails closed outside a TEST admission window and before Production activation', () => {
  assert.equal(metaQueueWorkerEnabled(preview, testStart + 1), true);
  for (const change of [
    { META_EXTERNAL_ENABLED: '0' }, { META_QUEUE_WORKER_ENABLED: '0' },
    { META_TEST_INGESTION_ENABLED: '0' }, { CRM_EMAIL_NOTIFICATIONS_ENABLED: '1' },
    { META_WEBHOOK_RECEIPT_ONLY: '1' }, { NOIDA_STAGING_MODE: '0' },
    { VERCEL_ENV: 'production' },
  ]) assert.equal(metaQueueWorkerEnabled({ ...preview, ...change }, testStart + 1), false);
  assert.equal(metaQueueWorkerEnabled(preview, testStart - 1), false);
  assert.equal(metaQueueWorkerEnabled(preview, testStart + 11 * 60_000), false);
  const production = { VERCEL: '1', VERCEL_ENV: 'production', VERCEL_PROJECT_ID: project,
    META_EXTERNAL_ENABLED: '1', META_QUEUE_WORKER_ENABLED: '1' };
  assert.equal(metaQueueWorkerEnabled(production), false);
  assert.equal(metaQueueWorkerEnabled({ ...production, META_PRODUCTION_INGESTION_ENABLED: '1' }), true);
});

test('Meta email gate excludes only Meta leads by default', () => {
  assert.equal(metaLeadEmailAllowed('meta-ads', {}), false);
  assert.equal(metaLeadEmailAllowed('meta-ads', { META_CRM_EMAIL_NOTIFICATIONS_ENABLED: '1' }), true);
  assert.equal(metaLeadEmailAllowed('google-ads', {}), true);
  assert.equal(metaLeadEmailAllowed('enquiry', {}), true);
  assert.deepEqual(activeEmailLeadFilter({}), { leadType: { $ne: 'meta-ads' } });
  assert.deepEqual(activeEmailLeadFilter({ META_CRM_EMAIL_NOTIFICATIONS_ENABLED: '1' }), {});
});

test('queued assignment and follow-up jobs cannot send Meta mail while disabled', async () => {
  const leadId = new mongoose.Types.ObjectId(), personId = new mongoose.Types.ObjectId();
  const now = new Date();
  const lead = { _id: leadId, leadType: 'meta-ads', assignedSalesperson: personId,
    office: undefined, team: undefined, nextFollowUpAt: now };
  const person = { _id: personId, role: 'salesperson', salespersonType: 'individual',
    active: true, email: 'synthetic@example.invalid' };
  let sent = 0, queued = 0, blocked = 0;
  const assignmentJob = { _id: leadId, lead: leadId, salesperson: personId, source: 'Meta Ads',
    assignedAt: now, createdAt: now, status: 'queued' };
  const followUpJob = { _id: 'synthetic-reminder', lead: leadId, salesperson: personId,
    kind: 'reminder', dueAt: now, createdAt: now, status: 'queued' };
  const db = { collection: (name: string) => {
    if (name === 'central-leads') return { findOne: async () => lead };
    if (name === 'users') return { findOne: async () => person };
    if (name === 'crm-assignment-notifications') return {
      findOne: async () => assignmentJob, findOneAndUpdate: async () => followUpJob,
      updateOne: async (_filter: unknown, update: { $setOnInsert?: unknown; $set?: {status?: string} }) => {
        if (update.$setOnInsert) queued++;
        if (update.$set?.status === 'blocked') blocked++;
        return { modifiedCount: 1 };
      },
    };
    throw Error('Unexpected collection');
  } };
  await prepareAssignmentActivityJob(db as never, { _id: new mongoose.Types.ObjectId(),
    lead: leadId, assignedSalesperson: personId, event: 'assigned', createdAt: now });
  await prepareAssignmentActivityJob(db as never, { _id: new mongoose.Types.ObjectId(),
    lead: leadId, assignedSalesperson: personId, event: 'reassigned', createdAt: now });
  assert.equal(queued, 0);
  const send = async () => { sent++; };
  assert.equal(await dispatchOneAssignmentNotification(db as never, {
    dashboardURL: 'https://test.invalid', startAt: new Date(now.getTime() - 1000), send,
  }), 'blocked');
  assert.equal(await dispatchOneCrmEmailJob(db as never, {
    dashboardURL: 'https://test.invalid', now, send,
  }), 'blocked');
  assert.equal(sent, 0);
  assert.equal(blocked, 2);
});

test('runtime identity is authenticated, short-lived, read-only and sanitized', async () => {
  const secret = 'S'.repeat(48), now = Date.parse('2026-12-23T09:05:00.000Z');
  const env = { ...preview, CRON_SECRET: secret,
    META_RUNTIME_IDENTITY_EXPIRES_AT: '2026-12-23T09:10:00.000Z',
    META_RUNTIME_EXPECTED_DB: 'omana-phase5-crm-stage-20261017a',
    META_RUNTIME_EXPECTED_HOST: 'cluster0.zshxfui.mongodb.net' };
  let connections = 0, pings = 0;
  const connect = async () => { connections++; return {
    databaseName: 'omana-phase5-crm-stage-20261017a',
    command: async (command: {ping: 1}) => { assert.deepEqual(command, { ping: 1 }); pings++; return { ok: 1 }; },
  }; };
  const request = (authorization?: string, body?: string) => new Request('https://preview.invalid/api/internal/meta-runtime-identity',
    { method: 'POST', headers: authorization ? { authorization } : undefined, body });
  const handler = createMetaRuntimeIdentityHandler(env, connect, () => now);
  assert.equal((await handler(request())).status, 404);
  assert.equal(connections, 0);
  const passed = await handler(request(`Bearer ${secret}`));
  assert.equal(passed.status, 200);
  assert.deepEqual(await passed.json(), { result: 'PASS' });
  assert.equal(pings, 1);
  assert.deepEqual(await (await handler(request(`Bearer ${secret}`, 'x'))).json(), { result: 'FAIL' });
  assert.equal((await createMetaRuntimeIdentityHandler({ ...env, META_RUNTIME_EXPECTED_DB: 'wrong' }, connect, () => now)(request(`Bearer ${secret}`))).status, 503);
  assert.equal((await createMetaRuntimeIdentityHandler(env, connect, () => now + 6 * 60_000)(request(`Bearer ${secret}`))).status, 404);
  assert.equal(connections, 1);
});
