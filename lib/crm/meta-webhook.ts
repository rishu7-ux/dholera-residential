import {metaConsentEvidence,type MetaConsentEvidence} from './meta-consent';
import {exportedQuestionConsent} from './meta-sheets-consent';
import {otpFormId,verifiedOtpFields} from './meta-otp-candidate-mapping';
import {metaLeadAllowedInEnvironment} from './meta-test-scope';
import {createHmac,timingSafeEqual} from 'node:crypto';
import type {InternalMetaLead} from './meta-lead-input';
export function validMetaSignature(body:Buffer,signature:string|null,secret:string){
 if(!secret||!signature||!/^sha256=[a-f\d]{64}$/.test(signature))return false;
 return timingSafeEqual(createHmac('sha256',secret).update(body).digest(),Buffer.from(signature.slice(7),'hex'));
}
type LeadData={id:string;form_id:string;field_data:{name:string;values:string[]}[];custom_disclaimer_responses?:unknown;created_time?:string;campaign_id?:string;campaign_name?:string;adset_name?:string;ad_name?:string};
export async function retrieveMetaLead(id:string,pageId:string,env:Record<string,string|undefined>,fetcher:typeof fetch=fetch):Promise<InternalMetaLead>{
 if(env.META_EXTERNAL_ENABLED!=='1'||!env.META_PAGE_ACCESS_TOKEN||!env.META_APP_SECRET||pageId!==env.META_PAGE_ID||!/^\d+$/.test(id)||!/^v\d+\.\d+$/.test(env.META_GRAPH_API_VERSION||''))throw Error('Meta configuration unavailable');
 if(!metaLeadAllowedInEnvironment(id,env))throw Error('Lead not approved for synthetic TEST');
 const url=new URL(`https://graph.facebook.com/${env.META_GRAPH_API_VERSION}/${id}`);
 url.searchParams.set('fields','id,form_id,created_time,custom_disclaimer_responses,field_data,campaign_id,campaign_name,adset_name,ad_name');
 url.searchParams.set('appsecret_proof',createHmac('sha256',env.META_APP_SECRET).update(env.META_PAGE_ACCESS_TOKEN).digest('hex'));
 const response=await fetcher(url,{headers:{Authorization:'Bearer '+env.META_PAGE_ACCESS_TOKEN},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Meta retrieval failed');
 const lead=await response.json() as LeadData;
 if(lead.id!==id||!Array.isArray(lead.field_data)||!env.META_APPROVED_FORM_IDS?.split(',').map(x=>x.trim()).includes(lead.form_id))throw Error('Meta form is not approved');
 // Form allowlisting requires documented consent review before activation.
 if(env.META_FORM_CONSENT_APPROVED!=='1')throw Error('Meta consent approval missing');
 if(lead.form_id===otpFormId){
  const row:Record<string,unknown>={};
  for(const item of lead.field_data){
   if(typeof item.name!=='string'||Object.hasOwn(row,item.name)||!Array.isArray(item.values)||item.values.length!==1||typeof item.values[0]!=='string')throw Error('Meta OTP answer unavailable');
   row[item.name]=item.values[0];
  }
  const evidence=exportedQuestionConsent(lead.form_id,row,env.META_SHEETS_QUESTION_CONSENT_POLICIES,lead.created_time||'',env.VERCEL_ENV==='production');
  if(!evidence)throw Error('Meta OTP consent unavailable');
  const answers=verifiedOtpFields(lead.form_id,row,env.META_OTP_ANSWER_MAPPING_POLICIES);
  return {...mapMetaLead(lead,evidence),...answers};
 }
 const evidence=metaConsentEvidence(lead.form_id,lead.custom_disclaimer_responses,env.META_FORM_CONSENT_POLICIES,lead.created_time);
 return mapMetaLead(lead,evidence);
}
/** Exact provider keys; never invent answers absent from a form. */
export function mapMetaLead(lead:LeadData,consentEvidence?:MetaConsentEvidence):InternalMetaLead{
 const field=(name:string)=>lead.field_data.find(x=>x.name===name)?.values?.[0]?.trim()||'';
 return {externalLeadId:lead.id,formId:lead.form_id,name:field('full_name')||[field('first_name'),field('last_name')].filter(Boolean).join(' '),phone:field('phone_number'),email:field('email')||undefined,city:field('city')||undefined,state:field('state')||undefined,plotBudget:field('what_is_your_budget_for_a_residential_plot')||undefined,visitPreference:field('when_would_you_be_available_for_a_site/office_visit')||undefined,consent:true,consentEvidence,campaignId:lead.campaign_id,campaignName:lead.campaign_name,adSetName:lead.adset_name,adName:lead.ad_name};
}
