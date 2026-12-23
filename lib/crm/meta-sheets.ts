import {isExcludedMetaDiagnosticLead} from './meta-synthetic-exclusions';
import {productionSheetsReady} from './meta-sheets-production';
import {exportedQuestionConsent} from './meta-sheets-consent';
import {verifiedOtpFields} from './meta-otp-candidate-mapping';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {resolveNoidaStagingMongoUri} from '../noida-staging-runtime';
import {normalizeMetaId,normalizeMetaPhone} from './meta-normalize';
import {metaConsentEvidence} from './meta-consent';
import {validateInternalMetaLead,type InternalMetaLead} from './meta-lead-input';
type Env=Record<string,string|undefined>;
export class MetaSheetsError extends Error{constructor(public code:string,public status=422){super(code)}}
export function sheetsTestEnabled(env:Env){
 if(env.META_SHEETS_ENABLED!=='1')return false;
 if(env.VERCEL_ENV==='production')return productionSheetsReady(env);
 if(env.VERCEL_ENV!=='preview'&&env.NOIDA_LOCAL_STAGING_MODE!=='1')return false;
 resolveNoidaStagingMongoUri(env);return true;
}
export function validSheetsSignature(body:string,timestamp:string|null,signature:string|null,env:Env,now=Date.now()){
 const secret=env.META_SHEETS_SECRET;
 if(!secret||secret.length<32||!timestamp||!/^\d{10}$/.test(timestamp)||Math.abs(now-Number(timestamp)*1000)>300000||!signature||!/^sha256=[a-f0-9]{64}$/.test(signature))return false;
 const hash=createHmac('sha256',secret).update(timestamp+'.'+body).digest();
 return timingSafeEqual(hash,Buffer.from(signature.slice(7),'hex'));
}
/** No consent is inferred from native export columns or the existence of a row. */
export function sheetsLead(payload:unknown,env:Env,now=Date.now()):InternalMetaLead{
 const value=payload as {row?:Record<string,unknown>;custom_disclaimer_responses?:unknown}|null;
 const row=value?.row;if(!row||typeof row!=='object'||Array.isArray(row))throw new MetaSheetsError('INVALID_ROW');
 let id:string,formId:string,phone:string;
 try{id=normalizeMetaId(row.id);formId=normalizeMetaId(row.form_id);phone=normalizeMetaPhone(row.phone_number)}catch{throw new MetaSheetsError('INVALID_ID_OR_PHONE')}
 if(isExcludedMetaDiagnosticLead(id))throw new MetaSheetsError('SYNTHETIC_LEAD_EXCLUDED',403);
 if(!(env.META_SHEETS_APPROVED_FORM_IDS||'').split(',').includes(formId))throw new MetaSheetsError('FORM_NOT_APPROVED',403);
 if(env.VERCEL_ENV!=='production'&&!(env.META_SHEETS_TEST_LEAD_IDS||'').split(',').includes(id))throw new MetaSheetsError('SYNTHETIC_ID_NOT_APPROVED',403);
 if(env.VERCEL_ENV==='production'&&!productionSheetsReady(env,now))throw new MetaSheetsError('PRODUCTION_SCOPE_UNAVAILABLE',503);
 const cutoff=Date.parse(env.META_SHEETS_NOT_BEFORE||''),created=typeof row.created_time==='string'?Date.parse(row.created_time):NaN;
 if(!Number.isFinite(cutoff)||!Number.isFinite(created)||created<cutoff||created>now+300000)throw new MetaSheetsError('OUTSIDE_APPROVED_TIME_WINDOW');
 let evidence;try{const question=exportedQuestionConsent(formId,row,env.META_SHEETS_QUESTION_CONSENT_POLICIES,new Date(created).toISOString(),env.VERCEL_ENV==='production');if(env.VERCEL_ENV==='production'&&!question)throw Error('Approved form question required');evidence=question??metaConsentEvidence(formId,value?.custom_disclaimer_responses,env.META_FORM_CONSENT_POLICIES,new Date(created).toISOString())}catch{throw new MetaSheetsError('CONSENT_EVIDENCE_REQUIRED')}
 let otpFields;try{otpFields=verifiedOtpFields(formId,row,env.META_OTP_ANSWER_MAPPING_POLICIES)}catch{throw new MetaSheetsError('FIELD_MAPPING_UNVERIFIED')}
 function text(key:string){const v=row![key];if(v===undefined||v==='')return undefined;if(typeof v!=='string'||v.length>180)throw new MetaSheetsError('INVALID_FIELD');return v.trim()||undefined}
 function optionalId(key:string){const v=text(key);if(!v)return undefined;try{return normalizeMetaId(v)}catch{throw new MetaSheetsError('INVALID_ATTRIBUTION_ID')}}
 const lead:InternalMetaLead={externalLeadId:id,formId,name:text('full_name')||'',phone,email:text('email'),city:text('city'),state:text('state'),campaignId:optionalId('campaign_id'),campaignName:text('campaign_name'),adSetId:optionalId('adset_id'),adSetName:text('adset_name'),adId:optionalId('ad_id'),adName:text('ad_name'),formName:text('form_name'),platform:text('platform'),providerCreatedAt:new Date(created).toISOString(),ingestionChannel:'google-sheets',consent:true,consentEvidence:evidence,...otpFields};
 const organic=text('is_organic');if(organic!==undefined){if(!['true','false','1','0'].includes(organic.toLowerCase()))throw new MetaSheetsError('INVALID_ORGANIC_FLAG');lead.isOrganic=['true','1'].includes(organic.toLowerCase())}
 try{validateInternalMetaLead(lead)}catch{throw new MetaSheetsError('INVALID_CONTACT')}
 return lead;
}
export async function handleSheetsRequest(request:Request,env:Env,ingest:(lead:InternalMetaLead)=>Promise<{duplicate:boolean}>){
 const headers={'Cache-Control':'private, no-store'};
 try{if(!sheetsTestEnabled(env))return Response.json({code:'SHEETS_TEST_DISABLED'},{status:503,headers})}catch{return Response.json({code:'TEST_ISOLATION_UNAVAILABLE'},{status:503,headers})}
 if(!request.headers.get('content-type')?.startsWith('application/json'))return Response.json({code:'JSON_REQUIRED'},{status:415,headers});
 const reader=request.body?.getReader();let raw='';if(!reader)return Response.json({code:'INVALID_BODY'},{status:400,headers});
 const chunks:Uint8Array[]=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>32768){await reader.cancel();return Response.json({code:'BODY_TOO_LARGE'},{status:413,headers})}chunks.push(value)}raw=Buffer.concat(chunks).toString('utf8');
 if(!validSheetsSignature(raw,request.headers.get('x-omana-timestamp'),request.headers.get('x-omana-signature'),env))return Response.json({code:'UNAUTHORIZED'},{status:401,headers});
 try{const lead=sheetsLead(JSON.parse(raw),env);const result=await ingest(lead);console.info('Meta Sheets ingestion',result.duplicate?'duplicate':'accepted');return Response.json({ok:true,duplicate:result.duplicate},{headers})}
 catch(error){const known=error instanceof MetaSheetsError;return Response.json({code:known?error.code:'RETRY_REQUIRED'},{status:known?error.status:503,headers})}
}
