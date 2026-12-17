import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const formId = '2513709082489017';
const oldDummyId = '1438057695072232';
const fields = {
  budget: 'what_is_your_property_investment_budget?',
  visit: 'when_you_will_available_for_office_visit_and_site_visit_',
  purchase: 'when_are_you_planning_to_purchase?',
  consent: 'i_agree_that_omana_projects_may_contact_me_by_phone,_whatsapp_or_email_regarding_my_property_enquiry_and_site_visit_preferences._my_personal_information_will_be_handled_according_to_the_omana_projects_privacy_policy.',
};
const allowed = {
  budget: new Set(['₹11–20 Lakhs', '₹20–30 Lakhs', '₹30–50 Lakhs', '₹50 Lakhs+']),
  visit: new Set(['With in 7 Days', 'With in 10 - 15 Days', 'With in 20 - 30 Days']),
  purchase: new Set(['With In 15 Days', 'With In 1 Month', 'With In 2 Month']),
  consent: new Set(['Yes,I Agree', 'No, I Donot Agree']),
};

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
if (!candidates.length) {
  console.log(JSON.stringify({ newControlledLead: 'PENDING' }));
  process.exit(0);
}
const lead = candidates[0];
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
console.log(JSON.stringify({
  newControlledLead: 'FOUND', reference, formIdMatches: lead.form_id === formId,
  submittedAtPresent: Number.isFinite(Date.parse(lead.created_time)),
  answerKeysAndValuesMatchMetaOptions: results,
  explicitYesAnswer: answers.get(fields.consent)?.[0] === 'Yes,I Agree',
}));
