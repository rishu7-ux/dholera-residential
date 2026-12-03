import {resolveNoidaStagingMongoUri} from '../noida-staging-runtime';
type Environment=Record<string,string|undefined>;
/** Existing TEST path is preserved. Production requires explicit opt-in, exact
 * project/database identity and the existing Payload database safety guard. */
export function brokerDeploymentMode(env:Environment):'preview'|'production'|null{
 if(env.VERCEL_ENV==='production'&&env.BROKER_REGISTRATION_ENABLED!=='1')return null;
 return brokerDatabaseIdentityMode(env);
}
/** Identity validation shared with the read-only report; grants no broker workflow access. */
export function brokerDatabaseIdentityMode(env:Environment):'preview'|'production'|null{
 if(env.VERCEL_ENV==='preview'&&env.NOIDA_STAGING_MODE==='1'){
  try{resolveNoidaStagingMongoUri(env);return 'preview';}catch{return null;}
 }
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_PROJECT_ID!=='prj_BaMZLgjsftAewYTezNLEV0zG5v7A'||env.NOIDA_STAGING_MODE!==undefined)return null;
 try{
  const value=resolveNoidaStagingMongoUri(env);if(!value)return null;const uri=new URL(value);
  if(uri.protocol!=='mongodb+srv:'||uri.hostname!=='dholera.wfgzru7.mongodb.net'||(decodeURIComponent(uri.pathname.slice(1))||'test')!=='test'||uri.port||uri.hash||env.NODE_TLS_REJECT_UNAUTHORIZED==='0')return null;
  for(const [key,value] of uri.searchParams){const option=key.toLowerCase();if((['tls','ssl'].includes(option)&&value!=='true')||(['tlsinsecure','tlsallowinvalidcertificates','tlsallowinvalidhostnames'].includes(option)&&value!=='false'))return null;}
  return 'production';
 }catch{return null;}
}
export const brokerProductionOrigin='https://dholeraresidentialplot.com';
