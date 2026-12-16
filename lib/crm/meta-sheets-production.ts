import {createHash,timingSafeEqual} from 'node:crypto';
import {otpConsentKey,otpFormId} from './meta-otp-candidate-mapping';
type Env=Record<string,string|undefined>;
const project='prj_BaMZLgjsftAewYTezNLEV0zG5v7A';
/** Two explicit switches and an independently provisioned immutable identity must agree. */
export function productionSheetsReady(env:Env,now=Date.now()){
 if(env.META_SHEETS_ENABLED!=='1'||env.META_SHEETS_PRODUCTION_ENABLED!=='1')return false;
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_PROJECT_ID!==project)return false;
 if(env.META_TEST_ONLY!==undefined||env.META_TEST_LEAD_IDS!==undefined||env.NOIDA_LOCAL_STAGING_MODE!==undefined||env.NOIDA_STAGING_MODE!==undefined)return false;
 if(!/^dpl_[A-Za-z0-9]+$/.test(env.VERCEL_DEPLOYMENT_ID||''))return false;
 const cutoff=env.META_SHEETS_NOT_BEFORE||'';if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(cutoff)||!Number.isFinite(Date.parse(cutoff))||new Date(cutoff).toISOString()!==cutoff||Date.parse(cutoff)>now)return false;
 if(!/^[A-Za-z0-9_-]{43,}$/.test(env.META_SHEETS_SECRET||''))return false;
 const ids=(env.META_SHEETS_APPROVED_FORM_IDS||'').split(',');if(!ids.length||ids.some(id=>!/^\d{1,40}$/.test(id))||new Set(ids).size!==ids.length)return false;
 let uri:URL;try{uri=new URL(env.MONGODB_URI||'')}catch{return false}if(uri.protocol!=='mongodb+srv:'||!uri.hostname||uri.port)return false;
 const name=decodeURIComponent(uri.pathname.slice(1))||'test';const identity=createHash('sha256').update(`${uri.hostname.toLowerCase()}\n${name}`).digest();const configured=env.META_SHEETS_PRODUCTION_DB_IDENTITY_SHA256||'';if(!/^[a-f0-9]{64}$/.test(configured)||!timingSafeEqual(identity,Buffer.from(configured,'hex')))return false;
 if(!env.META_SHEETS_QUESTION_CONSENT_POLICIES)return false;
 try{
  const policies=JSON.parse(env.META_SHEETS_QUESTION_CONSENT_POLICIES);
  if(!policies||typeof policies!=='object'||ids.some(id=>!policies[id]||policies[id].verified!==true))return false;
  if(ids.includes(otpFormId)){
   const consent=policies[otpFormId];
   const fields=JSON.parse(env.META_OTP_ANSWER_MAPPING_POLICIES||'{}')[otpFormId];
   if(consent.column!==otpConsentKey||consent.affirmativeAnswer!=='Yes,I Agree'||fields?.verified!==true)return false;
  }
 }catch{return false}
 return true;
}
/** Check the actual active connection's database before any ingestion operation. */
export function assertProductionSheetsDatabase(env:Env,actualDatabase:string){
 if(!productionSheetsReady(env))throw Error('Production Sheets configuration unavailable');
 const uri=new URL(env.MONGODB_URI||'');const expected=decodeURIComponent(uri.pathname.slice(1))||'test';if(actualDatabase!==expected)throw Error('Production Sheets database identity mismatch');
}
