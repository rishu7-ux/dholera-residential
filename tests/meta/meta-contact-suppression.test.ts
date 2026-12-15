import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {applyContactObjection, blocksGenericFollowUp, mayContactEnquiry, type ContactSuppression} from '../../lib/crm/meta-contact-suppression';
import {validateLeadOperationUpdate} from '../../lib/crm/lead-operations';

test('unknown and suppressed channels fail closed', () => {
  const state: ContactSuppression = {phone:'unknown', email:'suppressed', whatsapp:'clear'};
  assert.equal(mayContactEnquiry(state, 'phone'), false);
  assert.equal(mayContactEnquiry(state, 'email'), false);
  assert.equal(mayContactEnquiry(state, 'whatsapp'), true);
});

test('objection suppresses all requested channels without mutating source', () => {
  const state: ContactSuppression = {phone:'clear', email:'clear', whatsapp:'unknown'};
  const next = applyContactObjection(state, {kind:'objection',channels:['phone','email'],recordedAt:'2026-12-15T12:00:00Z',actorId:'synthetic-operator'});
  assert.deepEqual(next, {phone:'suppressed',email:'suppressed',whatsapp:'unknown'});
  assert.equal(state.phone, 'clear');
  assert.equal(mayContactEnquiry(next, 'phone'), false);
});

test('withdrawal is monotonic and invalid or ambiguous events are rejected', () => {
  const state: ContactSuppression = {phone:'suppressed', email:'clear', whatsapp:'unknown'};
  const event = {kind:'withdrawal' as const,channels:['email'] as const,recordedAt:'2026-12-15T12:00:00Z',actorId:'synthetic-operator'};
  assert.deepEqual(applyContactObjection(applyContactObjection(state,event),event), {phone:'suppressed',email:'suppressed',whatsapp:'unknown'});
  assert.throws(() => applyContactObjection(state, {...event,channels:[]}));
  assert.throws(() => applyContactObjection(state, {...event,actorId:''}));
  assert.throws(() => applyContactObjection(state, {...event,recordedAt:'invalid'}));
});

test('a suppressed, unknown or malformed channel blocks generic follow-up while legacy leads remain unchanged', () => {
  assert.equal(blocksGenericFollowUp(undefined), false);
  assert.equal(blocksGenericFollowUp({phone:'suppressed'}), true);
  assert.equal(blocksGenericFollowUp({phone:'unknown'}), true);
  assert.equal(blocksGenericFollowUp({}), true);
  assert.throws(() => validateLeadOperationUpdate({nextFollowUpAt:'2099-01-01T00:00:00Z'}, {contactSuppression:{phone:'suppressed'}}));
  assert.doesNotThrow(() => validateLeadOperationUpdate({nextFollowUpAt:null}, {contactSuppression:{phone:'suppressed'}}));
});
