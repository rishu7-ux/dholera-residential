import {it} from 'node:test';
import assert from 'node:assert/strict';
import {sheetsLead} from '../../lib/crm/meta-sheets';
import {mapOtpCandidateFields,otpCandidateKeys} from '../../lib/crm/meta-otp-candidate-mapping';
import {contactNoticeSha256} from '../../lib/crm/meta-sheets-consent';
import {globalRotation} from '../../lib/crm/global-rotation';
import {metaKey} from '../../lib/crm/meta-lead-input';

it('isolated synthetic mapping and two-office rotation retain consent and cutoff gates',()=>{
 const form='999111222333000',start='2026-12-16T00:00:00Z',now=Date.parse('2026-12-18T00:00:00Z');
 const env={META_SHEETS_APPROVED_FORM_IDS:form,META_SHEETS_TEST_LEAD_IDS:'999111222333001,999111222333002',META_SHEETS_NOT_BEFORE:start,META_SHEETS_QUESTION_CONSENT_POLICIES:JSON.stringify({[form]:{verified:true,column:'synthetic_contact_consent',affirmativeAnswer:'Yes, I agree',negativeAnswer:'No, I do not agree',disclosureVersion:'SYNTHETIC-ONLY',disclosureSha256:contactNoticeSha256}})};
 const source={form_id:form,created_time:'2026-12-17T00:00:00Z',full_name:'SYNTHETIC ONLY',phone_number:'9876543210',email:'synthetic@example.invalid',city:'SYNTHETIC CITY',state:'SYNTHETIC STATE',synthetic_contact_consent:'Yes, I agree',[otpCandidateKeys.budget]:'SYNTHETIC BUDGET',[otpCandidateKeys.visit]:'SYNTHETIC VISIT',[otpCandidateKeys.purchase]:'SYNTHETIC PURCHASE'};
 const leads=['999111222333001','999111222333002'].map(id=>{const row={...source,id};return {lead:sheetsLead({row},env,now),candidate:mapOtpCandidateFields(row)}});
 assert.equal(leads[0].lead.consentEvidence?.question?.answer,'Yes, I agree');assert.equal(leads[0].lead.email,'synthetic@example.invalid');assert.equal(leads[0].candidate.purchaseTiming,'SYNTHETIC PURCHASE');
 const roster=globalRotation([{id:'synthetic-noida',officeId:'noida',officeCode:'noida',teamId:'team-n'},{id:'synthetic-ahmedabad',officeId:'ahmedabad',officeCode:'ahmedabad',teamId:'team-a'}]);
 assert.deepEqual(roster.map(x=>x.id),['synthetic-noida','synthetic-ahmedabad']);assert.notEqual(metaKey(leads[0].lead.externalLeadId),metaKey(leads[1].lead.externalLeadId));assert.equal(metaKey(leads[0].lead.externalLeadId),metaKey(leads[0].lead.externalLeadId));
 assert.throws(()=>sheetsLead({row:{...source,id:'999111222333001',synthetic_contact_consent:'No, I do not agree'}},env,now),/CONSENT_EVIDENCE_REQUIRED/);
 assert.throws(()=>sheetsLead({row:{...source,id:'999111222333001',created_time:'2026-01-01T00:00:00Z'}},env,now),/OUTSIDE_APPROVED_TIME_WINDOW/);
});

it('known synthetic IDs cannot enter Sheets ingestion, including prefixed IDs',()=>{
 const form='999111222333000';const env={META_SHEETS_APPROVED_FORM_IDS:form,META_SHEETS_TEST_LEAD_IDS:'2106897863158605',META_SHEETS_NOT_BEFORE:'2026-01-01T00:00:00Z'};
 for(const id of ['2106897863158605','l:2106897863158605','1809250236823052','1139643312236375','2166519391417411'])assert.throws(()=>sheetsLead({row:{id,form_id:form,created_time:'2026-02-01T00:00:00Z',full_name:'SYNTHETIC',phone_number:'9876543210'}},env,Date.parse('2026-12-18T00:00:00Z')),/SYNTHETIC_LEAD_EXCLUDED/);
});

it('known diagnostic IDs are flagged for shared ingestion exclusion',async()=>{
 const {isExcludedMetaDiagnosticLead}=await import('../../lib/crm/meta-synthetic-exclusions');
 assert.equal(isExcludedMetaDiagnosticLead('2106897863158605'),true);assert.equal(isExcludedMetaDiagnosticLead('999111222333001'),false);
});
