import {resolveNoidaStagingMongoUri} from '../noida-staging-runtime';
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
 if(env.META_TEST_ONLY!==undefined||env.META_TEST_LEAD_IDS!==undefined)throw Error('Synthetic Meta configuration is Preview-only');
 return true;
}
