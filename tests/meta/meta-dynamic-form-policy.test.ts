import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { approvedContactNotice } from '../../lib/crm/meta-sheets-consent';
import { compatiblePolicy, mapApprovedFormLead, normalizeFormMetadata, type ApprovedTemplate } from '../../lib/crm/meta-dynamic-form-policy';

const pageId = '553642847833834';
const noticeHash = createHash('sha256').update(approvedContactNotice).digest('hex');
const raw = (id: string) => ({
  id, name: `Controlled form ${id}`, status: 'ACTIVE', privacy_policy_url: 'https://omanaprojects.com/privacy-policy',
  phone_otp_verification_type: 'OTP_REQUIRED', questions: [
    { key: 'budget', label: 'Budget', type: 'CUSTOM', options: [{ key: 'budget_low', value: '11–20 Lakhs' }, { key: 'budget_high', value: '20–30 Lakhs' }] },
    { key: 'consent', label: approvedContactNotice, type: 'CUSTOM', options: [{ key: 'yes', value: 'Yes, I agree' }, { key: 'no', value: 'No, I do not agree' }] },
    { key: 'full_name', label: 'Full name', type: 'FULL_NAME' },
    { key: 'phone_number', label: 'Phone', type: 'PHONE' },
  ],
});
const source = normalizeFormMetadata(raw('1001'), pageId);
const template: ApprovedTemplate = {
  pageId, fingerprint: source.fingerprint, noticeSha256: noticeHash, disclosureVersion: 'TEST-REVIEW-1',
  mapping: { name: 'full_name', phone: 'phone_number', budget: 'budget', consent: 'consent', affirmative: 'yes', negative: 'no' },
  route: { mode: 'balanced-offices', officeIds: ['111111111111111111111111', '222222222222222222222222'] },
  approvedBy: 'synthetic-admin', approvedAt: '2026-12-27T00:00:00.000Z',
};

test('new form with an exact approved metadata template inherits policy without a hardcoded form ID', () => {
  const next = normalizeFormMetadata(raw('2002'), pageId);
  assert.equal(source.fingerprint, next.fingerprint);
  const policy = compatiblePolicy(next, template, new Date('2026-12-28T00:00:00.000Z'));
  assert.equal(policy?.formId, '2002');
  assert.equal(policy?.route.mode, 'balanced-offices');
});

test('notice, privacy URL, OTP and answer changes fail closed', () => {
  for (const mutate of [
    (data: ReturnType<typeof raw>) => { data.questions[1].label += ' changed'; },
    (data: ReturnType<typeof raw>) => { data.privacy_policy_url = 'https://example.com/privacy'; },
    (data: ReturnType<typeof raw>) => { data.phone_otp_verification_type = 'OTP_OPTIONAL'; },
    (data: ReturnType<typeof raw>) => { data.questions[0]!.options![0]!.key = 'unreviewed'; },
  ]) {
    const data = raw('2003'); mutate(data);
    assert.equal(compatiblePolicy(normalizeFormMetadata(data, pageId), template, new Date()), null);
  }
  const noOtp = raw('2004') as Record<string, unknown>;
  delete noOtp.phone_otp_verification_type;
  const pendingOtp = normalizeFormMetadata(noOtp, pageId);
  assert.equal(pendingOtp.otp, 'UNKNOWN');
  assert.equal(compatiblePolicy(pendingOtp, template, new Date()), null);
  const noPrivacy = raw('2005') as Record<string, unknown>;
  delete noPrivacy.privacy_policy_url;
  const pendingPrivacy = normalizeFormMetadata(noPrivacy, pageId);
  assert.equal(pendingPrivacy.privacyPolicyUrl, '');
  assert.equal(compatiblePolicy(pendingPrivacy, template, new Date()), null);
  const emptyPrivacy = raw('2006');
  emptyPrivacy.privacy_policy_url = '';
  assert.equal(compatiblePolicy(normalizeFormMetadata(emptyPrivacy, pageId), template, new Date()), null);
});

test('explicit Yes maps exactly, while No, missing and unknown values are rejected', () => {
  const snapshot = normalizeFormMetadata(raw('2002'), pageId);
  const policy = compatiblePolicy(snapshot, template, new Date('2026-12-28T00:00:00.000Z'))!;
  const lead = { id: '3003', form_id: '2002', created_time: '2026-12-28T00:01:00.000Z', field_data: [
    { name: 'full_name', values: ['Synthetic Test'] }, { name: 'phone_number', values: ['9999999999'] },
    { name: 'budget', values: ['budget_low'] }, { name: 'consent', values: ['yes'] },
  ] };
  const mapped = mapApprovedFormLead(lead, snapshot, policy);
  assert.equal(mapped.plotBudget, '11–20 Lakhs');
  assert.equal(mapped.consentEvidence?.question?.answer, 'yes');
  for (const value of ['no', 'unknown']) assert.throws(() => mapApprovedFormLead({ ...lead, field_data: lead.field_data.map(row => row.name === 'consent' ? { ...row, values: [value] } : row) }, snapshot, policy));
  assert.throws(() => mapApprovedFormLead({ ...lead, field_data: lead.field_data.filter(row => row.name !== 'consent') }, snapshot, policy));
  assert.throws(() => mapApprovedFormLead({ ...lead, field_data: lead.field_data.map(row => row.name === 'budget' ? { ...row, values: ['unreviewed'] } : row) }, snapshot, policy));
  assert.throws(() => mapApprovedFormLead({ ...lead, created_time: '2026-12-26T23:59:00.000Z' }, snapshot, policy));
});
