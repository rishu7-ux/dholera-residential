import {it} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {otpCandidateKeys,otpConsentKey,otpFormId,otpOptionLabels,verifiedOtpFields} from '../../lib/crm/meta-otp-candidate-mapping';
import {contactNoticeSha256} from '../../lib/crm/meta-sheets-consent';
import {retrieveMetaLead} from '../../lib/crm/meta-webhook';
import {sheetsLead} from '../../lib/crm/meta-sheets';
import {globalRotation} from '../../lib/crm/global-rotation';
import {metaKey} from '../../lib/crm/meta-lead-input';
import {productionSheetsReady} from '../../lib/crm/meta-sheets-production';

const created = '2026-12-17T00:00:00Z';
const id = '999888777666555';
const answers = {
  budget: Object.keys(otpOptionLabels.budget),
  visit: Object.keys(otpOptionLabels.visit),
  purchase: Object.keys(otpOptionLabels.purchase),
};
const answerPolicy = JSON.stringify({[otpFormId]: {verified: true, ...answers}});
const consentPolicy = JSON.stringify({[otpFormId]: {
  verified: true, column: otpConsentKey, affirmativeAnswer: 'yes,i_agree', negativeAnswer: 'no,_i_donot_agree',
  disclosureVersion: 'SYNTHETIC_DIAGNOSTIC_ONLY', disclosureSha256: contactNoticeSha256,
}});
const row = {
  id, form_id: otpFormId, created_time: created, full_name: 'Synthetic Diagnostic', phone_number: '9876543210',
  [otpConsentKey]: 'yes,i_agree', [otpCandidateKeys.budget]: answers.budget[0],
  [otpCandidateKeys.visit]: answers.visit[0], [otpCandidateKeys.purchase]: answers.purchase[0],
};
const env = {
  META_EXTERNAL_ENABLED: '1', META_PAGE_ACCESS_TOKEN: 'synthetic-token', META_APP_SECRET: 'synthetic-secret',
  META_PAGE_ID: '456', META_GRAPH_API_VERSION: 'v99.0', META_APPROVED_FORM_IDS: otpFormId,
  META_FORM_CONSENT_APPROVED: '1', META_SHEETS_QUESTION_CONSENT_POLICIES: consentPolicy,
  META_OTP_ANSWER_MAPPING_POLICIES: answerPolicy,
};
const graphLead = (source: Record<string, unknown>) => ({
  id, form_id: otpFormId, created_time: created,
  custom_disclaimer_responses: [{checkbox_key: 'legacy', is_checked: '1'}],
  field_data: Object.entries(source).filter(([key]) => !['id','form_id','created_time'].includes(key))
    .map(([name,value]) => ({name,values:[value]})),
});
const fetchLead = (source: Record<string, unknown>): typeof fetch => async () => Response.json(graphLead(source));

it('maps the new form only with exact, verified consent and three selected answers', async () => {
  const lead = await retrieveMetaLead(id, '456', env, fetchLead(row));
  assert.equal(lead.consentEvidence?.basis, 'exported-contact-question');
  assert.equal(lead.consentEvidence?.question?.answer, 'yes,i_agree');
  assert.equal(lead.plotBudget, otpOptionLabels.budget[answers.budget[0]]);
  assert.equal(lead.visitPreference, otpOptionLabels.visit[answers.visit[0]]);
  assert.equal(lead.purchaseTiming, otpOptionLabels.purchase[answers.purchase[0]]);
  assert.equal(lead.consent, true);
});

it('rejects No and missing consent separately, even with legacy checkbox evidence', async () => {
  await assert.rejects(() => retrieveMetaLead(id, '456', env, fetchLead({...row,[otpConsentKey]:'no,_i_donot_agree'})));
  const missing = {...row} as Record<string, unknown>; delete missing[otpConsentKey];
  await assert.rejects(() => retrieveMetaLead(id, '456', env, fetchLead(missing)));
});

it('keeps new-form field mapping disabled without verified exact answers', async () => {
  assert.throws(() => verifiedOtpFields(otpFormId,row,undefined));
  assert.throws(() => verifiedOtpFields(otpFormId,row,JSON.stringify({[otpFormId]:{verified:false,...answers}})));
  await assert.rejects(() => retrieveMetaLead(id,'456',{...env,META_OTP_ANSWER_MAPPING_POLICIES:undefined},fetchLead(row)));
  await assert.rejects(() => retrieveMetaLead(id,'456',env,fetchLead({...row,[otpCandidateKeys.budget]:'OTHER'})));
});

it('maps every provider option key to its display label without accepting display text as an export key', () => {
  for (const [field, key] of Object.entries(otpCandidateKeys) as [keyof typeof otpCandidateKeys, string][]) {
    const output = {budget: 'plotBudget', visit: 'visitPreference', purchase: 'purchaseTiming'}[field] as
      'plotBudget' | 'visitPreference' | 'purchaseTiming';
    for (const [raw, label] of Object.entries(otpOptionLabels[field])) {
      assert.equal(verifiedOtpFields(otpFormId, {...row, [key]: raw}, answerPolicy)[output], label);
      if (raw !== label) assert.throws(() => verifiedOtpFields(otpFormId, {...row, [key]: label}, answerPolicy));
    }
  }
});

it('applies the same new-form mapping and consent gate to isolated Sheets input', () => {
  const settings = {...env, META_SHEETS_APPROVED_FORM_IDS:otpFormId,META_SHEETS_TEST_LEAD_IDS:id,META_SHEETS_NOT_BEFORE:'2026-12-16T00:00:00Z'};
  const now = Date.parse('2026-12-18T00:00:00Z');
  const lead = sheetsLead({row},settings,now);
  assert.equal(lead.purchaseTiming,otpOptionLabels.purchase[answers.purchase[0]]);
  assert.equal(lead.consentEvidence?.question?.answer,'yes,i_agree');
  assert.throws(() => sheetsLead({row:{...row,[otpConsentKey]:'no,_i_donot_agree'}},settings,now),/CONSENT_EVIDENCE_REQUIRED/);
  const missing = {...row} as Record<string, unknown>; delete missing[otpConsentKey];
  assert.throws(() => sheetsLead({row:missing},settings,now),/CONSENT_EVIDENCE_REQUIRED/);
});

it('retains stable deduplication and both office turns for this form', () => {
  assert.equal(metaKey(id),metaKey(id));
  assert.notEqual(metaKey(id),metaKey('999888777666556'));
  const people=globalRotation([
    {id:'n1',officeId:'noida',officeCode:'noida',teamId:'tn'},
    {id:'a1',officeId:'ahmedabad',officeCode:'ahmedabad',teamId:'ta'},
  ]);
  assert.deepEqual(people.map(person=>person.officeCode),['noida','ahmedabad']);
});

it('keeps Production Sheets readiness off until both new-form policies are verified', () => {
  const settings={
    VERCEL:'1',VERCEL_ENV:'production',VERCEL_PROJECT_ID:'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',
    VERCEL_DEPLOYMENT_ID:'dpl_Synthetic',MONGODB_URI:'mongodb+srv://synthetic:synthetic@synthetic.invalid/test',
    META_SHEETS_ENABLED:'1',META_SHEETS_PRODUCTION_ENABLED:'1',META_SHEETS_SECRET:'x'.repeat(43),
    META_SHEETS_NOT_BEFORE:'2026-01-01T00:00:00.000Z',META_SHEETS_APPROVED_FORM_IDS:otpFormId,
    META_SHEETS_PRODUCTION_DB_IDENTITY_SHA256:createHash('sha256').update('synthetic.invalid\ntest').digest('hex'),
    META_SHEETS_QUESTION_CONSENT_POLICIES:consentPolicy,
  };
  assert.equal(productionSheetsReady(settings),false);
  assert.equal(productionSheetsReady({...settings,META_OTP_ANSWER_MAPPING_POLICIES:answerPolicy}),true);
  assert.equal(productionSheetsReady({...settings,META_OTP_ANSWER_MAPPING_POLICIES:JSON.stringify({[otpFormId]:{verified:false,...answers}})}),false);
});
