import mongoose from 'mongoose';
import { compatiblePolicy, validateMapping, validateRoute,
  type ApprovedFormPolicy, type ApprovedTemplate, type FormFieldMapping, type FormRoute, type FormSnapshot } from './meta-dynamic-form-policy';

type Db = NonNullable<typeof mongoose.connection.db>;
export type RegistryStatus = 'pending-review' | 'approved' | 'auto-approved' | 'paused';
export type FormRegistryRecord = {
  _id: string;
  pageId: string;
  formId: string;
  snapshot: FormSnapshot;
  status: RegistryStatus;
  policy?: ApprovedFormPolicy;
  revision: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  updatedAt: Date;
};
type TemplateRecord = ApprovedTemplate & { _id: string; disabledAt?: Date };
const formKey = (pageId: string, formId: string) => `${pageId}:${formId}`;
const templateKey = (pageId: string, fingerprint: string) => `${pageId}:${fingerprint}`;
const forms = (db: Db) => db.collection<FormRegistryRecord>('crm-meta-forms');
const templates = (db: Db) => db.collection<TemplateRecord>('crm-meta-form-templates');

/** Metadata only. A changed fingerprint always removes the active policy. */
export async function recordDiscoveredForm(db: Db, snapshot: FormSnapshot, now = new Date()): Promise<FormRegistryRecord> {
  const _id = formKey(snapshot.pageId, snapshot.formId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await forms(db).findOne({ _id });
    if (!existing) {
      const template = await templates(db).findOne({ _id: templateKey(snapshot.pageId, snapshot.fingerprint) });
      const policy = template && !template.disabledAt ? compatiblePolicy(snapshot, template, now) : null;
      const record: FormRegistryRecord = { _id, pageId: snapshot.pageId, formId: snapshot.formId, snapshot,
        status: policy ? 'auto-approved' : 'pending-review', ...(policy ? { policy } : {}), revision: 1,
        firstSeenAt: now, lastSeenAt: now, updatedAt: now };
      try { await forms(db).insertOne(record, { writeConcern: { w: 'majority' } }); return record; }
      catch (error) { if ((error as { code?: number }).code !== 11000) throw error; continue; }
    }
    if (existing.snapshot.fingerprint === snapshot.fingerprint) {
      await forms(db).updateOne({ _id, revision: existing.revision }, { $set: { snapshot, lastSeenAt: now } });
      return { ...existing, snapshot, lastSeenAt: now };
    }
    const changed = await forms(db).findOneAndUpdate({ _id, revision: existing.revision },
      { $set: { snapshot, status: 'pending-review', lastSeenAt: now, updatedAt: now },
        $unset: { policy: '' }, $inc: { revision: 1 } }, { returnDocument: 'after', writeConcern: { w: 'majority' } });
    if (changed) return changed;
  }
  throw Error('Concurrent Meta form discovery requires retry');
}

export async function approvedForm(db: Db, pageId: string, formId: string): Promise<{ snapshot: FormSnapshot; policy: ApprovedFormPolicy } | null> {
  const record = await forms(db).findOne({ _id: formKey(pageId, formId) });
  if (!record?.policy || !['approved', 'auto-approved'].includes(record.status) ||
      record.snapshot.status !== 'ACTIVE' || record.snapshot.fingerprint !== record.policy.fingerprint ||
      record.pageId !== record.policy.pageId || record.formId !== record.policy.formId) return null;
  const template = await templates(db).findOne({ _id: templateKey(pageId, record.snapshot.fingerprint) });
  if (!template || template.disabledAt) return null;
  return { snapshot: record.snapshot, policy: record.policy };
}

export type ReviewInput = {
  pageId: string;
  formId: string;
  revision: number;
  noticeSha256: string;
  disclosureVersion: string;
  mapping: FormFieldMapping;
  route: FormRoute;
};

/** A server-authenticated Super Admin route supplies actorId. No direct browser DB write. */
export async function approveReviewedForm(db: Db, client: { startSession: () => ReturnType<typeof mongoose.connection.startSession> }, input: ReviewInput, actorId: string, now = new Date()) {
  if (!/^\d{1,40}$/.test(input.pageId) || !/^\d{1,40}$/.test(input.formId) ||
      !Number.isSafeInteger(input.revision) || input.revision < 1 ||
      !/^[a-f\d]{64}$/.test(input.noticeSha256) ||
      typeof input.disclosureVersion !== 'string' || !input.disclosureVersion.trim() || input.disclosureVersion.length > 180 ||
      !/^[a-f\d]{24}$/i.test(actorId)) throw Error('Invalid Meta form review');
  validateRoute(input.route);
  const session = await client.startSession();
  let stage = 'lookup';
  try {
    let result: ApprovedFormPolicy | undefined;
    try { await session.withTransaction(async () => {
      const _id = formKey(input.pageId, input.formId);
      const record = await forms(db).findOne({ _id, revision: input.revision, status: { $in: ['pending-review', 'paused'] } }, { session });
      if (!record || record.snapshot.status !== 'ACTIVE') throw Error('Meta form review is stale');
      stage = 'mapping';
      validateMapping(record.snapshot, input.mapping, input.noticeSha256);
      stage = 'offices';
      const officeIds = input.route.mode === 'office' ? [input.route.officeId] : input.route.officeIds;
      const activeOffices = await db.collection('crm-offices').find({ active: true }, { projection: { _id: 1 }, session }).toArray();
      const activeOfficeIds = new Set(activeOffices.map(office => String(office._id)));
      if (!officeIds.every(id => activeOfficeIds.has(id))) throw Error('Meta route office unavailable');
      stage = 'form-update';
      const policy: ApprovedFormPolicy = { formId: input.formId, pageId: input.pageId,
        fingerprint: record.snapshot.fingerprint, privacyPolicyUrl: record.snapshot.privacyPolicyUrl,
        noticeSha256: input.noticeSha256, disclosureVersion: input.disclosureVersion.trim(),
        mapping: input.mapping, route: input.route, activatedAt: now.toISOString(), status: 'approved', revision: input.revision + 1 };
      const updated = await forms(db).updateOne({ _id, revision: input.revision, status: { $in: ['pending-review', 'paused'] } },
        { $set: { status: 'approved', policy, updatedAt: now }, $inc: { revision: 1 } }, { session });
      if (updated.modifiedCount !== 1) throw Error('Meta form review changed concurrently');
      stage = 'template-update';
      const template: TemplateRecord = { _id: templateKey(input.pageId, record.snapshot.fingerprint), pageId: input.pageId,
        fingerprint: record.snapshot.fingerprint, noticeSha256: input.noticeSha256,
        disclosureVersion: input.disclosureVersion.trim(), mapping: input.mapping, route: input.route,
        approvedBy: actorId, approvedAt: now.toISOString() };
      const { _id: templateId, ...templateFields } = template;
      await templates(db).updateOne({ _id: templateId }, { $set: templateFields, $unset: { disabledAt: '' } }, { upsert: true, session });
      stage = 'audit';
      await db.collection('crm-meta-form-review-audit').insertOne({ formId: input.formId, pageId: input.pageId,
        actorId, action: 'approved', revision: policy.revision, fingerprint: policy.fingerprint,
        route: policy.route, at: now }, { session });
      result = policy;
    }); } catch (error) {
      if (error instanceof Error && /^(Invalid Meta|Meta )/.test(error.message)) throw error;
      const code = typeof (error as { code?: unknown })?.code === 'number' ? (error as { code: number }).code : null;
      console.error('meta_form_review_stage_failed', stage, error instanceof Error ? error.name : 'Unknown', code);
      throw Error(`Meta review operation failed: ${stage}`);
    }
    if (!result) throw Error('Meta form review did not complete');
    return result;
  } finally { await session.endSession(); }
}

/** Pauses this form and its exact template; later approval requires a fresh review. */
export async function disableReviewedForm(db: Db, client: { startSession: () => ReturnType<typeof mongoose.connection.startSession> },
  input: { pageId: string; formId: string; revision: number }, actorId: string, now = new Date()) {
  if (!/^\d{1,40}$/.test(input.pageId) || !/^\d{1,40}$/.test(input.formId) ||
      !Number.isSafeInteger(input.revision) || input.revision < 1 || !/^[a-f\d]{24}$/i.test(actorId)) throw Error('Invalid Meta form action');
  const session = await client.startSession();
  try {
    await session.withTransaction(async () => {
      const _id = formKey(input.pageId, input.formId);
      const record = await forms(db).findOne({ _id, revision: input.revision,
        status: { $in: ['approved', 'auto-approved'] } }, { session });
      if (!record?.policy) throw Error('Meta form state changed');
      const changed = await forms(db).updateOne({ _id, revision: input.revision },
        { $set: { status: 'paused', updatedAt: now }, $unset: { policy: '' }, $inc: { revision: 1 } }, { session });
      if (changed.modifiedCount !== 1) throw Error('Meta form state changed');
      await templates(db).updateOne({ _id: templateKey(input.pageId, record.snapshot.fingerprint) },
        { $set: { disabledAt: now } }, { session });
      await db.collection('crm-meta-form-review-audit').insertOne({ formId: input.formId, pageId: input.pageId,
        actorId, action: 'disabled', revision: input.revision + 1, fingerprint: record.snapshot.fingerprint, at: now }, { session });
    });
  } finally { await session.endSession(); }
}
