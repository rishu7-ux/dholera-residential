import {createHash} from 'node:crypto';
import type {MetaConsentEvidence} from './meta-consent';
import {otpConsentKey,isOtpFormId} from './meta-otp-candidate-mapping';
export const approvedContactNotice='I agree that Omana Projects may contact me by phone, WhatsApp or email regarding my property enquiry and site visit preferences. My personal information will be handled according to the Omana Projects Privacy Policy.';
export const contactNoticeSha256=createHash('sha256').update(approvedContactNotice).digest('hex');
/** Only a form-specific, verified export mapping may establish question consent. */
export function exportedQuestionConsent(formId:string,row:Record<string,unknown>,policiesJson:string|undefined,createdTime:string,production=false):MetaConsentEvidence|undefined{
 let policies;try{policies=JSON.parse(policiesJson||'{}')}catch{throw Error('Question consent configuration invalid')}
 const p=policies?.[formId];if(p===undefined)return undefined;
 if(isOtpFormId(formId)&&p?.column!==otpConsentKey)throw Error('OTP consent field mismatch');
 if(isOtpFormId(formId)&&p?.affirmativeAnswer!=='yes,i_agree')throw Error('OTP affirmative answer mismatch');
 if(!p||p.verified!==true||typeof p.column!=='string'||(!p.column.length||p.column.length>1000||/[\u0000-\u001f]/.test(p.column))||['__proto__','constructor','prototype','lead_status','is_organic','id','created_time','full_name','phone_number','email','form_id','campaign_name','form_name','platform','ad_id','ad_name','adset_id','adset_name','campaign_id','city','state'].includes(p.column)||typeof p.affirmativeAnswer!=='string'||(!production&&!(p.affirmativeAnswer==='Yes, I agree'||(formId==='1155855653982143'&&p.affirmativeAnswer==='yes_i_agree_')||(isOtpFormId(formId)&&p.affirmativeAnswer==='yes,i_agree')))||!p.affirmativeAnswer.trim()||p.affirmativeAnswer.length>180||!p.affirmativeAnswer.trim().toLowerCase().includes('agree')||/^(?:no|not|disagree|false|dummy|test)/i.test(p.affirmativeAnswer.trim())||typeof p.negativeAnswer!=='string'||!p.negativeAnswer.trim()||p.negativeAnswer===p.affirmativeAnswer||p.disclosureSha256!==contactNoticeSha256||typeof p.disclosureVersion!=='string'||!p.disclosureVersion.trim()||p.disclosureVersion.length>180)throw Error('Verified question consent mapping required');
 const answer=row[p.column];
 if(!Object.hasOwn(row,p.column)||typeof answer!=='string'||answer.length>180||answer.trim()!==p.affirmativeAnswer)throw Error('Affirmative contact consent missing');
 if(!Number.isFinite(Date.parse(createdTime)))throw Error('Invalid provider timestamp');
 return {version:1,formId,disclosureVersion:p.disclosureVersion,privacyPolicyUrl:'https://omanaprojects.com/privacy-policy',basis:'exported-contact-question',responses:[],question:{fieldKey:p.column,answer,affirmativeAnswer:p.affirmativeAnswer,disclosureSha256:p.disclosureSha256},retrievedAt:new Date().toISOString(),providerCreatedAt:createdTime};
}
