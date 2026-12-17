import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { retrieveMetaLead } from '../lib/crm/meta-webhook.ts';
import { contactNoticeSha256 } from '../lib/crm/meta-sheets-consent.ts';
import { otpOptionLabels } from '../lib/crm/meta-otp-candidate-mapping.ts';
import { metaKey } from '../lib/crm/meta-lead-input.ts';
import { metaPhoneAliases } from '../lib/crm/meta-normalize.ts';
import { MongoClient } from 'mongodb';
import mongoose from 'mongoose';
import { prepareNoidaLocalStagingEnvironment } from '../lib/noida-staging-runtime.ts';

const formId = '2513709082489017';
const oldDummyId = '1438057695072232';
const fields = {
  budget: 'what_is_your_property_investment_budget?',
  visit: 'when_you_will_available_for_office_visit_and_site_visit_',
  purchase: 'when_are_you_planning_to_purchase?',
  consent: 'i_agree_that_omana_projects_may_contact_me_by_phone,_whatsapp_or_email_regarding_my_property_enquiry_and_site_visit_preferences._my_personal_information_will_be_handled_according_to_the_omana_projects_privacy_policy.',
};
const allowed = {
  budget: new Set(['₹11–20_lakhs', '₹20–30_lakhs', '₹30–50_lakhs', '₹50_lakhs+']),
  visit: new Set(['with_in_7_days_', 'with_in_10_-_15_days', 'with_in_20_-_30_days']),
  purchase: new Set(['with_in_15_days_', 'with_in_1_month_', 'with_in_2_month_']),
  consent: new Set(['yes,i_agree', 'no,_i_donot_agree']),
};
function verifiedTestUri() {
  const uri = new URL(execFileSync('/usr/bin/security', [
    'find-generic-password', '-s', 'noida-crm-test-uri-20261119', '-w',
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim());
  uri.searchParams.set('authSource', 'admin');
  uri.searchParams.set('tls', 'true');
  uri.searchParams.set('w', 'majority');
  if (uri.hostname !== 'cluster0.zshxfui.mongodb.net' ||
      uri.pathname !== '/omana-phase5-crm-stage-20261017a' ||
      decodeURIComponent(uri.username) !== 'noida_stage_app') {
    throw new Error('Unverified TEST database identity');
  }
  return uri;
}

const token = execFileSync('/usr/bin/security', [
  'find-generic-password', '-s', 'omana-meta-page-token-test-rotated-20261207', '-w',
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
if (!token || token.length < 40) throw new Error('Private TEST Page token unavailable');
const url = new URL(`https://graph.facebook.com/v27.0/${formId}/leads`);
url.searchParams.set('fields', 'id,created_time,form_id,field_data');
url.searchParams.set('limit', '10');
const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
if (!response.ok) throw new Error(`Meta API read failed: HTTP ${response.status}`);
const body = await response.json();
if (!Array.isArray(body.data)) throw new Error('Meta API returned an unexpected response');
const candidates = body.data.filter(lead => lead?.form_id === formId && lead?.id !== oldDummyId);
const requestedIngestion = process.argv.find(arg => arg.startsWith('--ingest-unique='));
const requestedInspection = process.argv.find(arg => arg.startsWith('--inspect-lead='));
const requestedSavedDuplicate = process.argv.find(arg => arg.startsWith('--verify-saved-duplicate='));
if ([requestedIngestion, requestedInspection, requestedSavedDuplicate].filter(Boolean).length > 1) {
  throw new Error('Select only one lead operation');
}
if (!candidates.length) {
  console.log(JSON.stringify({ newControlledLead: 'PENDING' }));
  process.exit(0);
}
const requestedLeadId = requestedIngestion?.slice('--ingest-unique='.length) ||
  requestedInspection?.slice('--inspect-lead='.length) ||
  requestedSavedDuplicate?.slice('--verify-saved-duplicate='.length);
if ((requestedIngestion || requestedInspection || requestedSavedDuplicate) &&
    !/^\d{1,40}$/.test(requestedLeadId || '')) {
  throw new Error('Invalid lead ID');
}
const lead = requestedLeadId
  ? candidates.find(item => item.id === requestedLeadId)
  : candidates[0];
if (!lead) throw new Error('Requested controlled lead unavailable');
const answers = new Map();
for (const field of lead.field_data ?? []) {
  if (typeof field?.name !== 'string' || !Array.isArray(field.values)) continue;
  if (answers.has(field.name)) throw new Error('Ambiguous duplicate answer key');
  answers.set(field.name, field.values);
}
const results = {};
for (const [name, key] of Object.entries(fields)) {
  const values = answers.get(key);
  results[name] = Array.isArray(values) && values.length === 1 && allowed[name].has(values[0]);
}
const reference = createHash('sha256').update(String(lead.id)).digest('hex').slice(0, 12);
const contact = {
  namePresent: typeof answers.get('full_name')?.[0] === 'string' && !!answers.get('full_name')[0].trim(),
  phonePresent: typeof answers.get('phone_number')?.[0] === 'string' && !!answers.get('phone_number')[0].trim(),
  emailPresent: typeof answers.get('email')?.[0] === 'string' && !!answers.get('email')[0].trim(),
};
if (!Object.values(results).every(Boolean) || !Object.values(contact).every(Boolean) ||
    answers.get(fields.consent)?.[0] !== 'yes,i_agree') {
  const client = new MongoClient(verifiedTestUri().toString());
  let saved = false;
  let contactCollision = false;
  try {
    await client.connect();
    const db = client.db();
    assert.equal(db.databaseName, 'omana-phase5-crm-stage-20261017a');
    saved = await db.collection('central-leads').countDocuments({
      idempotencyKey: metaKey(String(lead.id)),
    }) > 0;
    const phone = answers.get('phone_number')?.[0];
    const email = answers.get('email')?.[0];
    contactCollision = !!((typeof phone === 'string' &&
      await db.collection('central-leads').countDocuments({ phone: { $in: metaPhoneAliases(phone) } })) ||
      (typeof email === 'string' && await db.collection('central-leads').countDocuments({
        email: email.trim().toLowerCase(),
      })));
  } finally {
    await client.close();
  }
  console.log(JSON.stringify({
    newControlledLead: 'FOUND', reference, leadIdMatchesRequested: !!requestedLeadId,
    formIdMatches: lead.form_id === formId,
    providerCreatedAt: lead.created_time,
    freshAfterPublication: Date.parse(lead.created_time) >= Date.parse('2026-12-17T07:04:00.000Z'),
    answerKeysAndValuesMatchMetaOptions: results, contactFields: contact,
    nonContactFieldNames: [...answers.keys()].filter(name =>
      !['full_name', 'phone_number', 'email'].includes(name)),
    answerValueClasses: Object.fromEntries(Object.entries(fields).map(([name, key]) => {
      const value = answers.get(key)?.[0];
      return [name, typeof value !== 'string' ? 'missing' :
        /test lead|dummy data|placeholder/i.test(value) ? 'test-placeholder' :
        allowed[name].has(value) ? 'approved-option' : 'unrecognized'];
    })),
    explicitYesAnswer: answers.get(fields.consent)?.[0] === 'yes,i_agree',
    testCrm: { saved, contactCollision },
    eligibleForTestIngestion: false,
  }));
  process.exit(0);
}
const mapped = await retrieveMetaLead(String(lead.id), '553642847833834', {
  META_EXTERNAL_ENABLED: '1', META_PAGE_ACCESS_TOKEN: 'in-memory-mapper-test',
  META_APP_SECRET: 'in-memory-mapper-test', META_PAGE_ID: '553642847833834',
  META_GRAPH_API_VERSION: 'v27.0', META_APPROVED_FORM_IDS: formId,
  META_FORM_CONSENT_APPROVED: '1',
  META_SHEETS_QUESTION_CONSENT_POLICIES: JSON.stringify({ [formId]: {
    verified: true, column: fields.consent, affirmativeAnswer: 'yes,i_agree',
    negativeAnswer: 'no,_i_donot_agree', disclosureSha256: contactNoticeSha256,
    disclosureVersion: 'META-FORM-2513709082489017-2026-12-16-TEST',
  } }),
  META_OTP_ANSWER_MAPPING_POLICIES: JSON.stringify({ [formId]: {
    verified: true,
    budget: Object.keys(otpOptionLabels.budget),
    visit: Object.keys(otpOptionLabels.visit),
    purchase: Object.keys(otpOptionLabels.purchase),
  } }),
}, async () => Response.json(lead));
assert.equal(mapped.name, answers.get('full_name')?.[0]?.trim());
assert.equal(mapped.phone, answers.get('phone_number')?.[0]?.trim());
assert.equal(mapped.email, answers.get('email')?.[0]?.trim());
assert.equal(mapped.plotBudget, otpOptionLabels.budget[answers.get(fields.budget)?.[0]]);
assert.equal(mapped.visitPreference, otpOptionLabels.visit[answers.get(fields.visit)?.[0]]);
assert.equal(mapped.purchaseTiming, otpOptionLabels.purchase[answers.get(fields.purchase)?.[0]]);
assert.equal(mapped.consentEvidence?.question?.answer, 'yes,i_agree');
const testUri = verifiedTestUri();
const client = new MongoClient(testUri.toString());
let testCrm;
try {
  await client.connect();
  const db = client.db();
  const key = metaKey(String(lead.id));
  const count = await db.collection('central-leads').countDocuments({ idempotencyKey: key });
  const stored = await db.collection('central-leads').findOne({ idempotencyKey: key },
    { projection: { _id: 1, office: 1, team: 1, assignedSalesperson: 1,
      consent: 1, budget: 1, attribution: 1 } });
  const inboxCount = await db.collection('crm-meta-webhook-inbox').countDocuments({
    _id: `553642847833834:${lead.id}`,
  });
  const collisionByPhone = await db.collection('central-leads').countDocuments({
    idempotencyKey: { $ne: key }, phone: { $in: metaPhoneAliases(mapped.phone) },
  });
  const collisionByEmail = mapped.email ? await db.collection('central-leads').countDocuments({
    idempotencyKey: { $ne: key }, email: mapped.email.toLowerCase(),
  }) : 0;
  let officeCode = null;
  let assignmentOfficeMatches = false;
  let assigneeType = null;
  let automaticAssignmentActivity = false;
  if (stored?.assignedSalesperson) {
    const person = await db.collection('users').findOne({ _id: stored.assignedSalesperson },
      { projection: { salespersonType: 1 } });
    assigneeType = person?.salespersonType ?? null;
    automaticAssignmentActivity = await db.collection('crm-activities').countDocuments({
      lead: stored._id, event: 'assigned', 'details.mode': 'automatic-round-robin',
    }) === 1;
  }
  if (stored?.office && stored?.assignedSalesperson) {
    const office = await db.collection('crm-offices').findOne({ _id: stored.office }, { projection: { code: 1 } });
    const person = await db.collection('users').findOne({ _id: stored.assignedSalesperson },
      { projection: { office: 1, team: 1 } });
    officeCode = office?.code ?? null;
    assignmentOfficeMatches = !!person && String(person.office) === String(stored.office) &&
      String(person.team) === String(stored.team);
  }
  testCrm = { saved: count === 1, recordCount: count, webhookInboxCount: inboxCount,
    contactCollision: collisionByPhone > 0 || collisionByEmail > 0,
    collisionByPhone: collisionByPhone > 0, collisionByEmail: collisionByEmail > 0,
    officeCode, leadOfficePresent: !!stored?.office, leadTeamPresent: !!stored?.team,
    assigned: !!stored?.assignedSalesperson, assigneeType, automaticAssignmentActivity,
    savedAnswersMatch: !!stored?.attribution && stored.budget === mapped.plotBudget &&
      stored.attribution.plotBudget === mapped.plotBudget &&
      stored.attribution.visitPreference === mapped.visitPreference &&
      stored.attribution.purchaseTiming === mapped.purchaseTiming,
    savedConsentEvidenceMatches: stored?.consent === true &&
      stored?.attribution?.consentEvidence?.formId === formId &&
      stored.attribution.consentEvidence.question?.answer === 'yes,i_agree',
    assignmentOfficeMatches };
} finally {
  await client.close();
}
let actualDuplicatePathPassed = null;
if (process.argv.includes('--verify-duplicate')) {
  if (testCrm.saved || !testCrm.collisionByEmail || testCrm.collisionByPhone) {
    throw new Error('Controlled duplicate preconditions changed');
  }
  Object.assign(process.env, prepareNoidaLocalStagingEnvironment({
    NOIDA_LOCAL_STAGING_MODE: '1', MONGODB_URI: testUri.toString(),
    PAYLOAD_SECRET: randomBytes(48).toString('hex'), NOIDA_SMTP_DELIVERY_ENABLED: '0',
  }));
  Object.assign(process.env, {
    CRM_EMAIL_NOTIFICATIONS_ENABLED: '0', META_EXTERNAL_ENABLED: '0', META_SHEETS_ENABLED: '0',
    META_INTERNAL_TEST_INGEST: '1', BROKER_AUTO_DELETE_ENABLED: '0',
  });
  const { ingestInternalMetaLead } = await import('../lib/crm/meta-internal.ts');
  try {
    await mongoose.connect(testUri.toString(), { autoIndex: false });
    const db = mongoose.connection.db;
    assert.ok(db);
    assert.equal(db.databaseName, 'omana-phase5-crm-stage-20261017a');
    const existing = await db.collection('central-leads').findOne({ email: mapped.email.toLowerCase() },
      { projection: { _id: 1, updatedAt: 1 } });
    assert.ok(existing);
    const before = await db.collection('crm-assignment-counters').findOne(
      { key: 'crm-global-equal-distribution-v1' }, { projection: { sequence: 1 } });
    const result = await ingestInternalMetaLead(mapped);
    assert.equal(result.duplicate, true);
    assert.equal(result.id, String(existing._id));
    const after = await db.collection('crm-assignment-counters').findOne(
      { key: 'crm-global-equal-distribution-v1' }, { projection: { sequence: 1 } });
    assert.equal(after?.sequence, before?.sequence);
    const unchanged = await db.collection('central-leads').findOne({ _id: existing._id },
      { projection: { updatedAt: 1 } });
    assert.equal(unchanged?.updatedAt?.getTime(), existing.updatedAt?.getTime());
    assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: metaKey(String(lead.id)) }), 0);
    actualDuplicatePathPassed = true;
  } finally {
    await mongoose.disconnect();
  }
}
let savedLeadDuplicatePathPassed = null;
if (requestedSavedDuplicate) {
  if (process.argv.includes('--verify-duplicate') || !testCrm.saved || testCrm.recordCount !== 1 ||
      testCrm.contactCollision || requestedLeadId !== lead.id) {
    throw new Error('Saved TEST duplicate preconditions unavailable');
  }
  Object.assign(process.env, prepareNoidaLocalStagingEnvironment({
    NOIDA_LOCAL_STAGING_MODE: '1', MONGODB_URI: testUri.toString(),
    PAYLOAD_SECRET: randomBytes(48).toString('hex'), NOIDA_SMTP_DELIVERY_ENABLED: '0',
  }));
  Object.assign(process.env, {
    CRM_EMAIL_NOTIFICATIONS_ENABLED: '0', NOIDA_ASSIGNMENT_EMAIL_ENABLED: '0',
    META_EXTERNAL_ENABLED: '0', META_SHEETS_ENABLED: '0',
    META_INTERNAL_TEST_INGEST: '1', BROKER_AUTO_DELETE_ENABLED: '0',
  });
  const { ingestInternalMetaLead } = await import('../lib/crm/meta-internal.ts');
  try {
    await mongoose.connect(testUri.toString(), { autoIndex: false });
    const db = mongoose.connection.db;
    assert.equal(db?.databaseName, 'omana-phase5-crm-stage-20261017a');
    assert.ok(db);
    const key = metaKey(lead.id);
    const existing = await db.collection('central-leads').findOne({ idempotencyKey: key },
      { projection: { _id: 1, updatedAt: 1, assignedSalesperson: 1 } });
    assert.ok(existing?.assignedSalesperson);
    const before = await db.collection('crm-assignment-counters').findOne(
      { key: 'crm-global-equal-distribution-v1' }, { projection: { sequence: 1 } });
    const duplicate = await ingestInternalMetaLead(mapped);
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.id, String(existing._id));
    const after = await db.collection('crm-assignment-counters').findOne(
      { key: 'crm-global-equal-distribution-v1' }, { projection: { sequence: 1 } });
    assert.equal(after?.sequence, before?.sequence);
    const unchanged = await db.collection('central-leads').findOne({ _id: existing._id },
      { projection: { updatedAt: 1, assignedSalesperson: 1 } });
    assert.equal(unchanged?.updatedAt?.getTime(), existing.updatedAt?.getTime());
    assert.equal(String(unchanged?.assignedSalesperson), String(existing.assignedSalesperson));
    assert.equal(await db.collection('central-leads').countDocuments({ idempotencyKey: key }), 1);
    savedLeadDuplicatePathPassed = true;
  } finally {
    await mongoose.disconnect();
  }
}
let controlledTestIngestion = null;
if (requestedIngestion) {
  const expectedLeadId = requestedIngestion.slice('--ingest-unique='.length);
  if (process.argv.includes('--verify-duplicate') ||
      !/^\d{1,40}$/.test(expectedLeadId) || lead.id !== expectedLeadId ||
      !Number.isFinite(Date.parse(lead.created_time)) ||
      Date.parse(lead.created_time) < Date.parse('2026-12-17T07:04:00.000Z') ||
      !Object.values(results).every(Boolean) || !Object.values(contact).every(Boolean) ||
      answers.get(fields.consent)?.[0] !== 'yes,i_agree' ||
      testCrm.saved || testCrm.contactCollision) {
    throw new Error('Controlled TEST ingestion preconditions unavailable');
  }
  Object.assign(process.env, prepareNoidaLocalStagingEnvironment({
    NOIDA_LOCAL_STAGING_MODE: '1', MONGODB_URI: testUri.toString(),
    PAYLOAD_SECRET: randomBytes(48).toString('hex'), NOIDA_SMTP_DELIVERY_ENABLED: '0',
  }));
  Object.assign(process.env, {
    CRM_EMAIL_NOTIFICATIONS_ENABLED: '0', NOIDA_ASSIGNMENT_EMAIL_ENABLED: '0',
    META_EXTERNAL_ENABLED: '0', META_SHEETS_ENABLED: '0',
    META_INTERNAL_TEST_INGEST: '1', BROKER_AUTO_DELETE_ENABLED: '0',
  });
  const { ingestInternalMetaLead } = await import('../lib/crm/meta-internal.ts');
  try {
    await mongoose.connect(testUri.toString(), { autoIndex: false });
    assert.equal(mongoose.connection.db?.databaseName, 'omana-phase5-crm-stage-20261017a');
    const db = mongoose.connection.db;
    assert.ok(db);
    const settings = await db.collection('crm-assignment-settings').findOne({ key: 'global' },
      { projection: { mode: 1 } });
    assert.notEqual(settings?.mode, 'manual', 'TEST automatic assignment is disabled');
    const offices = await db.collection('crm-offices').find({ active: true },
      { projection: { _id: 1 } }).toArray();
    const officeIds = offices.map(office => office._id);
    const teams = await db.collection('crm-teams').find({ active: true, office: { $in: officeIds } },
      { projection: { _id: 1, office: 1, salespeople: 1 } }).toArray();
    const teamById = new Map(teams.map(team => [String(team._id), team]));
    const eligible = await db.collection('users').find({
      role: 'salesperson', active: true, eligibleForAssignment: true,
    }, { projection: { _id: 1, office: 1, team: 1, salespersonType: 1 } }).toArray();
    assert.ok(eligible.some(person => {
      if (person.salespersonType === 'individual') return !person.office && !person.team;
      const team = teamById.get(String(person.team || ''));
      return officeIds.some(id => String(id) === String(person.office)) &&
        String(team?.office) === String(person.office) &&
        Array.isArray(team?.salespeople) &&
        team.salespeople.some(id => String(id) === String(person._id));
    }), 'No eligible TEST salesperson for automatic assignment');
    const result = await ingestInternalMetaLead(mapped);
    assert.equal(result.duplicate, false);
    const saved = await db.collection('central-leads').findOne({ idempotencyKey: metaKey(expectedLeadId) },
      { projection: { _id: 1, office: 1, team: 1, assignedSalesperson: 1 } });
    assert.ok(saved?.assignedSalesperson);
    const assignee = await db.collection('users').findOne({ _id: saved.assignedSalesperson },
      { projection: { office: 1, team: 1, salespersonType: 1 } });
    const officeAndTeamMatch = !!saved.office && !!saved.team &&
      String(assignee?.office) === String(saved.office) &&
      String(assignee?.team) === String(saved.team);
    const individualMatch = assignee?.salespersonType === 'individual' &&
      !saved.office && !saved.team && !assignee.office && !assignee.team;
    assert.ok(officeAndTeamMatch || individualMatch);
    assert.equal(await db.collection('crm-activities').countDocuments({
      lead: saved._id, event: 'assigned', 'details.mode': 'automatic-round-robin',
    }), 1);
    controlledTestIngestion = { saved: true, assigned: true,
      assignmentKind: individualMatch ? 'individual' : 'office', officeAndTeamMatch };
  } finally {
    await mongoose.disconnect();
  }
}
console.log(JSON.stringify({
  newControlledLead: 'FOUND', reference, candidateCount: candidates.length,
  leadIdMatchesRequested: !!requestedLeadId,
  freshAfterPublication: Date.parse(lead.created_time) >= Date.parse('2026-12-17T07:04:00.000Z'),
  formIdMatches: lead.form_id === formId,
  submittedAtPresent: Number.isFinite(Date.parse(lead.created_time)),
  answerKeysAndValuesMatchMetaOptions: results,
  contactFields: contact,
  explicitYesAnswer: answers.get(fields.consent)?.[0] === 'yes,i_agree',
  actualLeadPassesCrmMapper: true,
  testCrm,
  actualDuplicatePathPassed,
  savedLeadDuplicatePathPassed,
  controlledTestIngestion,
}));
