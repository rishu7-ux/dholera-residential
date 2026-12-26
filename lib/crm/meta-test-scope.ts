import {resolveNoidaStagingMongoUri} from '../noida-staging-runtime';
import {createHmac} from 'node:crypto';
import {isOtpFormId} from './meta-otp-candidate-mapping';
type Environment=Record<string,string|undefined>;
/** A valid provider signature does not establish that an event is synthetic. */
export function metaLeadAllowedInEnvironment(id:string,env:Environment):boolean{
 if(env.VERCEL_ENV==='preview'){
  if(env.META_TEST_ONLY!=='1')throw Error('Preview requires synthetic-only Meta scope');
  // Reuse the existing project, host, database, username and SMTP identity guard.
  resolveNoidaStagingMongoUri(env);
  const ids=(env.META_TEST_LEAD_IDS||'').split(',').map(value=>value.trim()).filter(Boolean);
  if(ids.length>100||ids.some(value=>!/^\d{1,40}$/.test(value)))throw Error('Invalid synthetic lead allowlist');
  return ids.includes(id);
 }
 if(env.META_TEST_ONLY!==undefined||env.META_TEST_LEAD_IDS!==undefined||env.META_TEST_DYNAMIC_ADMISSION!==undefined||env.META_TEST_ADMISSION_FORM_ID!==undefined||env.META_TEST_NOT_BEFORE!==undefined||env.META_TEST_ADMISSION_EXPIRES_AT!==undefined)throw Error('Synthetic Meta configuration is Preview-only');
 return true;
}

/** Admit an unknown Preview ID only after Meta itself lists it as a test lead. */
export async function admitMetaTestLead(id:string,env:Environment,fetcher:typeof fetch=fetch):Promise<boolean>{
 if(!/^\d{1,40}$/.test(id))return false;
 if(metaLeadAllowedInEnvironment(id,env))return true;
 if(env.VERCEL_ENV!=='preview'||env.META_TEST_DYNAMIC_ADMISSION!=='1')return false;
 const admittedForm = env.META_TEST_ADMISSION_FORM_ID || '';
 if(env.META_EXTERNAL_ENABLED!=='1'||env.META_WEBHOOK_RECEIPT_ONLY==='1'||env.CRM_EMAIL_NOTIFICATIONS_ENABLED!=='0'||
   !isOtpFormId(admittedForm)||!env.META_APPROVED_FORM_IDS?.split(',').map(value=>value.trim()).includes(admittedForm)||
   !env.META_PAGE_ACCESS_TOKEN||!env.META_APP_SECRET||!/^v\d+\.\d+$/.test(env.META_GRAPH_API_VERSION||''))throw Error('Synthetic TEST admission configuration unavailable');
 const since=env.META_TEST_NOT_BEFORE||'',until=env.META_TEST_ADMISSION_EXPIRES_AT||'';
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(since)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(until))throw Error('Synthetic TEST admission window unavailable');
 const start=Date.parse(since),end=Date.parse(until),now=Date.now();
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>48*3600000||now>end||now<start)return false;
 const token=env.META_PAGE_ACCESS_TOKEN,version=env.META_GRAPH_API_VERSION;
 const proof=createHmac('sha256',env.META_APP_SECRET).update(token).digest('hex');
 const headers={Authorization:'Bearer '+token};
 const listUrl=new URL(`https://graph.facebook.com/${version}/${admittedForm}/test_leads`);
 listUrl.searchParams.set('fields','id');listUrl.searchParams.set('limit','100');listUrl.searchParams.set('appsecret_proof',proof);
 const list=await fetcher(listUrl,{headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!list.ok)throw Error('Meta test-lead membership unavailable');
 const listing=await list.json() as {data?:{id?:string}[]};
 if(!Array.isArray(listing.data)||!listing.data.some(item=>item.id===id))return false;
 const leadUrl=new URL(`https://graph.facebook.com/${version}/${id}`);
 leadUrl.searchParams.set('fields','id,form_id,created_time');leadUrl.searchParams.set('appsecret_proof',proof);
 const response=await fetcher(leadUrl,{headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Meta test-lead identity unavailable');
 const lead=await response.json() as {id?:string;form_id?:string;created_time?:string};
 const created=Date.parse(lead.created_time||'');
 return lead.id===id&&lead.form_id===admittedForm&&Number.isFinite(created)&&created>=start&&created<=end;
}
