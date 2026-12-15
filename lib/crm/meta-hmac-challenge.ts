import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
const project='prj_BaMZLgjsftAewYTezNLEV0zG5v7A';
type Env=Record<string,string|undefined>;
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const denied=()=>Response.json({error:'Not found'},{status:404,headers});
function safe(a:string,b:string){return timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest())}
/** Staged deployment only. No database access, secrets, payloads or signatures are logged. */
export function createMetaHmacChallenge(env:Env,clock=()=>Date.now()){
 return async (request:Request)=>{
  const now=clock(),expiry=Date.parse(env.META_HMAC_CHALLENGE_EXPIRES_AT||''),nonce=env.META_HMAC_CHALLENGE_NONCE||'',auth=env.META_HMAC_CHALLENGE_AUTH||'',key=env.META_SHEETS_SECRET||'';
  const bearer=/^Bearer ([A-Za-z0-9_-]{43,})$/.exec(request.headers.get('authorization')||'');
  let host='';try{host=new URL(request.url).hostname}catch{return denied()}
  if(request.method!=='POST'||env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_PROJECT_ID!==project||!/^dpl_[A-Za-z0-9]+$/.test(env.VERCEL_DEPLOYMENT_ID||'')||!env.VERCEL_URL||host!==env.VERCEL_URL||!host.endsWith('.vercel.app')||env.META_SHEETS_ENABLED==='1'||env.META_SHEETS_PRODUCTION_ENABLED==='1'||!Number.isFinite(expiry)||expiry<=now||expiry-now>15*60*1000||!/^[A-Za-z0-9_-]{43,}$/.test(nonce)||!/^[A-Za-z0-9_-]{43,}$/.test(auth)||!/^[A-Za-z0-9_-]{43,}$/.test(key)||!bearer||!safe(bearer[1],auth))return denied();
  const length=request.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>256))return denied();
  if(!request.body)return denied();let size=0;const chunks:Uint8Array[]=[];const reader=request.body.getReader();
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>256){await reader.cancel();return denied()}chunks.push(part.value)}}catch{return denied()}
  let data:unknown;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return denied()}
  if(!data||typeof data!=='object'||Array.isArray(data))return denied();const obj=data as Record<string,unknown>;
  if(Object.keys(obj).length!==1||typeof obj.signature!=='string'||!/^sha256=[a-f0-9]{64}$/.test(obj.signature)||clock()>=expiry)return denied();
  const expected='sha256='+createHmac('sha256',key).update('omana-meta-hmac-staged-v1.'+nonce).digest('hex');
  if(!safe(obj.signature,expected))return denied();
  return Response.json({ok:true,deploymentId:env.VERCEL_DEPLOYMENT_ID},{headers});
 };
}
