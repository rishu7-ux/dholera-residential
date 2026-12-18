import {brokerLeadScope} from '../../../../../lib/brokers/scope';
import {documentCollectionState} from '../../../../../lib/brokers/documents';
import {approvedBrokerPolicy} from '../../../../../lib/brokers/company-policy';
import {brokerContext,sameOrigin,privateHeaders as headers} from '../../../../../lib/brokers/runtime';
import {canVerify,documentReleaseGates} from '../../../../../lib/brokers/policy';
import {resendInvitation} from '../../../../../lib/brokers/invitations';
import {reassignBroker} from '../../../../../lib/brokers/management';
import {BrokerRecycleError,recycleBroker} from '../../../../../lib/brokers/recycle-bin';
import {originalBrokerInviters} from '../../../../../lib/brokers/attribution';
import {editAndResendInvitation,InvitationEditError} from '../../../../../lib/brokers/edit-invitation';
export const runtime='nodejs';export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,context:Context){try{const{id}=await context.params;if(!/^[a-f\d]{24}$/i.test(id))return Response.json({error:'Not found'},{status:404,headers});const s=await brokerContext(request);if(!s)return Response.json({error:'Authentication required'},{status:401,headers});const broker=await s.db.collection('crm-brokers').findOne({...s.filter,_id:s.objectId(id)});if(!broker)return Response.json({error:'Not found'},{status:404,headers});const page=Math.max(1,Math.floor(Number(new URL(request.url).searchParams.get('page'))||1));const[activity,total]=await Promise.all([s.db.collection('crm-broker-activities').aggregate([{$match:{broker:broker._id}},{$sort:{createdAt:-1,_id:-1}},{$skip:(page-1)*25},{$limit:25},{$lookup:{from:'users',localField:'actor',foreignField:'_id',as:'actorRecord',pipeline:[{$project:{name:1}}]}},{$set:{actorName:{$arrayElemAt:['$actorRecord.name',0]}}},{$project:{actorRecord:0}}]).toArray(),s.db.collection('crm-broker-activities').countDocuments({broker:broker._id})]);
 // Salespeople never receive KYC drafts or document metadata.
 const registration=canVerify(s.actor)?await s.db.collection('crm-broker-private').findOne({broker:broker._id},{projection:{draft:1,requiredDocuments:1}}):null;
 const leadFilter={broker:broker._id,deletedAt:{$exists:false},office:broker.office,team:broker.team,...brokerLeadScope(s.actor,s.objectId)};
 const inviterId=(await originalBrokerInviters(s.db,[broker])).get(String(broker._id));
 const [assignee,inviter,team,office,performance]=await Promise.all([s.db.collection('users').findOne({_id:broker.assignedSalesperson},{projection:{name:1}}),inviterId?s.db.collection('users').findOne({_id:s.objectId(inviterId)},{projection:{name:1}}):null,s.db.collection('crm-teams').findOne({_id:broker.team},{projection:{name:1}}),s.db.collection('crm-offices').findOne({_id:broker.office},{projection:{name:1}}),s.db.collection('central-leads').aggregate([{$match:leadFilter},{$group:{_id:'$priority',count:{$sum:1}}}]).toArray()]);
 return Response.json({broker:{...broker,assignedSalespersonName:assignee?.name||'',invitedByName:inviter?.name||'',teamName:team?.name||'',officeName:office?.name||''},performance,activity,total,page,registration,optionalDocuments:canVerify(s.actor)?approvedBrokerPolicy()?.optionalDocuments||[]:[],documentGates:documentReleaseGates(),documentCollection:documentCollectionState()},{headers});}catch{return Response.json({error:'Broker history unavailable'},{status:503,headers})}}
export async function POST(request:Request,context:Context){if(!sameOrigin(request))return Response.json({error:'Same-origin required'},{status:403,headers});try{const{id}=await context.params;if(!/^[a-f\d]{24}$/i.test(id))throw Error();const s=await brokerContext(request);if(!s)return Response.json({error:'Authentication required'},{status:401,headers});const raw=await request.text();if(raw.length>5000)throw Error();const b=JSON.parse(raw);if(!Number.isInteger(b.revision)||b.revision<0)throw Error();
 if(b.action==='resend')return Response.json(await resendInvitation(s,id,b.revision,new URL(request.url).origin),{headers});
 if(b.action==='edit-resend'){
  const result=await editAndResendInvitation(s,id,b.revision,b.details,new URL(request.url).origin);
  return Response.json(result,{status:result.emailState==='failed'?502:200,headers});
 }
 if(b.action==='reassign')await reassignBroker(s,id,b.revision,b.target||{});
 else return Response.json({error:'This registration workflow has no approval, rejection or correction action'},{status:403,headers});return Response.json({ok:true},{headers});
 }catch(error){if(error instanceof InvitationEditError)return Response.json({error:error.message},{status:error.status,headers});return Response.json({error:'Action denied, application changed, or required security checks are incomplete. Refresh before retrying.'},{status:409,headers})}}
export async function DELETE(request:Request,context:Context){
 if(!sameOrigin(request))return Response.json({error:'Same-origin required'},{status:403,headers});
 try{
  const{id}=await context.params,s=await brokerContext(request);
  if(!s)return Response.json({error:'Authentication required'},{status:401,headers});
  if(s.actor.active===false||!['super-admin',null,undefined].includes(s.actor.role))return Response.json({error:'Super Admin access required'},{status:403,headers});
  const revision=request.headers.get('if-match'),body=await request.text();
  let input:Record<string,unknown>;
  try{const parsed=body.length<=1200?JSON.parse(body):null;input=parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};}catch{input={};}
  if(!revision||!/^\d+$/.test(revision)||input.confirm!=='RECYCLE'||typeof input.reason!=='string')return Response.json({error:'Recycle confirmation and reason required'},{status:400,headers});
  return Response.json(await recycleBroker(s,id,Number(revision),input.reason),{headers});
 }catch(error){if(error instanceof BrokerRecycleError)return Response.json({error:error.message},{status:409,headers});return Response.json({error:'Recycle unavailable. Refresh and try again.'},{status:503,headers})}
}
