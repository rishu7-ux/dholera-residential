import {documentCollectionState} from '../../../lib/brokers/documents';
import {approvedBrokerPolicy} from '../../../lib/brokers/company-policy';
import { brokerDatabase, sameOrigin, privateHeaders as headers } from '../../../lib/brokers/runtime';
import { digest, documentReleaseGates } from '../../../lib/brokers/policy';
import { registrationSession, requestOtp, verifyOtp, saveDraft } from '../../../lib/brokers/registration';
import {registrationSaveFailure} from '../../../lib/brokers/registration-errors';
export const runtime='nodejs';export const dynamic='force-dynamic';
const cookieName='__Host-omana-broker';
function cookie(r:Request){return r.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1)||''}
export async function GET(request:Request){try{const s=await brokerDatabase(),p=await registrationSession(s,cookie(request));if(!p)return Response.json({error:'Registration authentication required'},{status:401,headers});const b=await s.db.collection('crm-brokers').findOne({_id:p.broker},{projection:{name:1,agencyName:1,status:1,brokerId:1,updatedAt:1,email:1,phone:1,revision:1}});const policy=approvedBrokerPolicy();return Response.json({application:b,draft:p.draft?{...p.draft,consent:!!policy&&p.consentVersion===policy.consentVersion&&p.draft.consent===true}:null,requiredDocuments:Array.isArray(p.requiredDocuments)?p.requiredDocuments:[],policy:policy?{version:policy.version,consentVersion:policy.consentVersion,consentText:policy.consentText,officialFormAvailable:true,documentRequirements:policy.requiredDocuments,optionalDocuments:policy.optionalDocuments||[]}:null,gates:documentReleaseGates(),documentCollection:documentCollectionState()},{headers})}catch{return Response.json({error:'Registration unavailable'},{status:503,headers})}}
export async function POST(request:Request){if(!sameOrigin(request))return Response.json({error:'Same-origin request required'},{status:403,headers});try{
 const raw=await request.text();if(raw.length>10000)return Response.json({error:'Form too large'},{status:413,headers});const body=JSON.parse(raw),s=await brokerDatabase();
 if(body.action==='otp'){
 // Persistent per-invitation rate and attempt budget is shared by all Vercel instances.
 await requestOtp(s,String(body.token||''));return Response.json({message:'If the invitation is valid, a verification email has been queued.'},{headers});}
 if(body.action==='verify'){const session=await verifyOtp(s,String(body.token||''),String(body.code||''));if(!session)return Response.json({error:'Invalid or expired code. Request a fresh invitation after five attempts.'},{status:400,headers});return Response.json({ok:true},{headers:{...headers,'Set-Cookie':`${cookieName}=${session}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=1800`}})}
 if(body.action==='logout'){
 const rawSession=cookie(request);
 if(/^[A-Za-z0-9_-]{43}$/.test(rawSession))await s.db.collection('crm-broker-private').updateOne({sessionHash:digest(rawSession)},{$unset:{sessionHash:'',sessionExpiresAt:''}});
 return Response.json({ok:true},{headers:{...headers,'Set-Cookie':`${cookieName}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`}});
 }
 if(!['draft','submit'].includes(body.action))return Response.json({error:'Invalid action'},{status:400,headers});
 await saveDraft(s,cookie(request),body.draft,body.action==='submit');return Response.json({ok:true},{headers});
 }catch(error){const failure=registrationSaveFailure(error);return Response.json({error:failure.message},{status:failure.status,headers})}}
