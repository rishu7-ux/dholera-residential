import {it} from 'node:test';
import assert from 'node:assert/strict';
import {sheetsLead} from '../../lib/crm/meta-sheets';
const form='1666272221663594',lead='880000000000001';
const env={META_SHEETS_APPROVED_FORM_IDS:form,META_SHEETS_TEST_LEAD_IDS:lead,META_SHEETS_NOT_BEFORE:'2026-12-16T00:00:00.000Z'};
const row={id:lead,form_id:form,created_time:'2026-12-17T00:00:00.000Z',full_name:'SYNTHETIC ONLY',phone_number:'9876543210',what_is_your_property_investment_budget:'synthetic',phone_otp_verified:'true'};
const now=Date.parse('2026-12-18T00:00:00.000Z');
it('OTP and enquiry fields do not constitute a verified contact consent',()=>{
 assert.throws(()=>sheetsLead({row},env,now),/CONSENT_EVIDENCE_REQUIRED/);
 for(const value of ['', 'dummy','No, I do not agree','Yes, I agree'])assert.throws(()=>sheetsLead({row:{...row,contact_consent:value}},env,now),/CONSENT_EVIDENCE_REQUIRED/);
});
it('historical and unapproved forms are rejected independently of consent',()=>{
 assert.throws(()=>sheetsLead({row:{...row,created_time:'2026-12-15T00:00:00.000Z'}},env,now),/OUTSIDE_APPROVED_TIME_WINDOW/);
 assert.throws(()=>sheetsLead({row:{...row,form_id:'1210686461616936'}},env,now),/FORM_NOT_APPROVED/);
 assert.throws(()=>sheetsLead({row:{...row,id:'1809250236823052'}},env,now),/SYNTHETIC_ID_NOT_APPROVED/);
});
