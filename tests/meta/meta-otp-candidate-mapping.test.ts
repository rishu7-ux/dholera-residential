import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mapOtpCandidateFields,otpCandidateKeys} from '../../lib/crm/meta-otp-candidate-mapping';
import {sheetsLead} from '../../lib/crm/meta-sheets';
it('preserves synthetic candidate answers and leaves missing fields absent',()=>{
 const row={[otpCandidateKeys.budget]:' SYNTHETIC BUDGET ',[otpCandidateKeys.visit]:'SYNTHETIC VISIT',[otpCandidateKeys.purchase]:'SYNTHETIC PURCHASE'};
 assert.deepEqual(mapOtpCandidateFields(row),{plotBudget:'SYNTHETIC BUDGET',visitPreference:'SYNTHETIC VISIT',purchaseTiming:'SYNTHETIC PURCHASE'});
 assert.deepEqual(mapOtpCandidateFields({}),{plotBudget:undefined,visitPreference:undefined,purchaseTiming:undefined});
 assert.throws(()=>mapOtpCandidateFields({[otpCandidateKeys.budget]:['unexpected']}));assert.throws(()=>mapOtpCandidateFields({[otpCandidateKeys.visit]:'x'.repeat(181)}));
});
it('candidate answers cannot establish consent',()=>{
 const row={id:'999111222333444',form_id:'1666272221663594',created_time:'2026-12-17T00:00:00Z',full_name:'SYNTHETIC',phone_number:'9876543210',[otpCandidateKeys.budget]:'SYNTHETIC'};
 const env={META_SHEETS_APPROVED_FORM_IDS:row.form_id,META_SHEETS_TEST_LEAD_IDS:row.id,META_SHEETS_NOT_BEFORE:'2026-12-16T00:00:00Z'};
 assert.throws(()=>sheetsLead({row},env,Date.parse('2026-12-18T00:00:00Z')),/CONSENT_EVIDENCE_REQUIRED/);
});
