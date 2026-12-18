import {brokerLeadScope} from '../../../../lib/brokers/scope';
import { createInvitation, resendInvitation } from '../../../../lib/brokers/invitations';
import { inviteSchema, documentReleaseGates } from '../../../../lib/brokers/policy';
import { brokerContext, brokerAssignment, teamLeaderOwnBrokerAssignment, sameOrigin, privateHeaders as headers } from '../../../../lib/brokers/runtime';
import { originalBrokerInviterNames } from '../../../../lib/brokers/attribution';
import {historicalBrokerFilterOptions} from '../../../../lib/brokers/filter-options';
import {isSuperAdmin} from '../../../../lib/crm/access';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const state=await brokerContext(request);
    if(!state) return Response.json({error:'Authentication required'},{status:401,headers});
    if(new URL(request.url).searchParams.get('mode')==='historical-filter-options'){
      if(!isSuperAdmin(state.actor)||state.actor.active===false)return Response.json({error:'Super Admin access required'},{status:403,headers});
      return Response.json({offices:await historicalBrokerFilterOptions(state)},{headers});
    }
    const url=new URL(request.url), page=Math.max(1,Math.min(10000,Number(url.searchParams.get('page'))||1));
    const selected:Record<string,unknown>={};
    for(const [param,field] of [['office','office'],['team','team'],['salesperson','assignedSalesperson']]){
      const value=url.searchParams.get(param);if(value){if(param==='office'&&value==='individual'){selected.office=null;selected.team=null;continue;}if(!/^[a-f\d]{24}$/i.test(value))return Response.json({error:'Invalid filter'},{status:400,headers});selected[field]=state.objectId(value);}
    }
    const ownership=url.searchParams.get('ownership')||'all';
    if(!['all','mine','team'].includes(ownership)||(ownership!=='all'&&state.actor.role!=='team-leader'))return Response.json({error:'Invalid broker ownership filter'},{status:403,headers});
    const mine={owner:state.objectId(String(state.actor.id)),assignedSalesperson:null};
    const teamBrokers={assignedSalesperson:{$exists:true,$ne:null}};
    const authorizedFilter={$and:[state.filter,selected,...(ownership==='mine'?[mine]:ownership==='team'?[teamBrokers]:[])]};
    if(url.searchParams.get('mode')==='registered-options') {
      const office=url.searchParams.get('office')||'',q=(url.searchParams.get('q')||'').trim().slice(0,80);
      if(office!=='individual'&&!/^[a-f\d]{24}$/i.test(office))return Response.json({docs:[]},{headers});
      const search=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const docs=await state.db.collection('crm-brokers').aggregate([
        {$match:{$and:[authorizedFilter,{status:'registered',office:office==='individual'?null:state.objectId(office),...(office==='individual'?{team:null}:{})},...(q?[{$or:[{name:{$regex:search,$options:'i'}},{brokerId:{$regex:search,$options:'i'}},{agencyName:{$regex:search,$options:'i'}}]}]:[])]}},
        {$sort:{name:1,_id:1}},{$limit:100},
        {$project:{name:1,brokerId:1,agencyName:1,invitedBy:1,assignedSalesperson:1}}
      ]).toArray();const names=await originalBrokerInviterNames(state.db,docs,state.objectId);return Response.json({docs:docs.map(b=>({_id:b._id,name:b.name,brokerId:b.brokerId,agencyName:b.agencyName,invitedByName:names.get(String(b._id))||'Unknown'}))},{headers});
    }
    if(url.searchParams.get('mode')==='leads'){
      const priority=url.searchParams.get('priority'),brokerId=url.searchParams.get('broker');
      if(brokerId&&!/^[a-f\d]{24}$/i.test(brokerId))return Response.json({error:'Invalid broker filter'},{status:400,headers});
      const ownLead=brokerLeadScope(state.actor,state.objectId);
      const pipeline=[{$match:{broker:brokerId?state.objectId(brokerId):{$exists:true},deletedAt:{$exists:false},...ownLead,...(priority?{priority}:{})}},{$lookup:{from:'crm-brokers',localField:'broker',foreignField:'_id',as:'brokerRecord',pipeline:[{$match:authorizedFilter}]}},{$match:{'brokerRecord.0':{$exists:true}}},{$match:{$expr:{$and:[{$eq:[{$ifNull:['$office',null]},{$ifNull:[{$arrayElemAt:['$brokerRecord.office',0]},null]}]},{$eq:[{$ifNull:['$team',null]},{$ifNull:[{$arrayElemAt:['$brokerRecord.team',0]},null]}]}]}}}];
      const [leads,count]=await Promise.all([state.db.collection('central-leads').aggregate([...pipeline,{$sort:{createdAt:-1}},{$skip:(page-1)*20},{$limit:20},{$lookup:{from:'users',localField:'assignedSalesperson',foreignField:'_id',as:'assignee'}},{$project:{name:1,phone:1,project:1,status:1,priority:1,createdAt:1,updatedAt:1,brokerName:{$arrayElemAt:['$brokerRecord.name',0]},assignedSalespersonName:{$arrayElemAt:['$assignee.name',0]}}}]).toArray(),state.db.collection('central-leads').aggregate([...pipeline,{$count:'total'}]).toArray()]);
      const [counts,expired,leadCounts]=await Promise.all([
        state.db.collection('crm-brokers').aggregate([{$match:authorizedFilter},{$group:{_id:'$status',count:{$sum:1}}}]).toArray(),
        state.db.collection('crm-brokers').countDocuments({...authorizedFilter,status:'invited',invitationExpiresAt:{$lte:new Date()}}),
        state.db.collection('central-leads').aggregate([{$match:{broker:{$exists:true},deletedAt:{$exists:false},...ownLead}},...pipeline.slice(1),{$group:{_id:'$priority',count:{$sum:1}}}]).toArray(),
      ]);
      return Response.json({leads,total:count[0]?.total||0,page,counts,expired,leadCounts},{headers});
    }
    const status=url.searchParams.get('status'), q=(url.searchParams.get('q')||'').slice(0,120);
    const filter={...authorizedFilter,...(status==='expired'?{status:'invited',invitationExpiresAt:{$lte:new Date()}}:status?{status}:{}),...(q?{name:{$regex:q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$options:'i'}}:{})};
    const [docs,total,counts]=await Promise.all([
      state.db.collection('crm-brokers').aggregate([{$match:filter},{$sort:{createdAt:-1,_id:-1}},{$skip:(page-1)*20},{$limit:20},{$lookup:{from:'users',localField:'assignedSalesperson',foreignField:'_id',as:'assignee',pipeline:[{$project:{name:1}}]}},{$lookup:{from:'crm-offices',localField:'office',foreignField:'_id',as:'officeRecord',pipeline:[{$project:{name:1}}]}},{$project:{name:1,agencyName:1,phone:1,email:1,status:1,revision:1,brokerId:1,submittedAt:1,invitationExpiresAt:1,emailState:1,createdAt:1,office:1,team:1,invitedBy:1,assignedSalesperson:1,assignedSalespersonName:{$arrayElemAt:['$assignee.name',0]},officeName:{$arrayElemAt:['$officeRecord.name',0]}}}]).toArray(),
      state.db.collection('crm-brokers').countDocuments(filter),
      state.db.collection('crm-brokers').aggregate([{$match:authorizedFilter},{$group:{_id:'$status',count:{$sum:1}}}]).toArray(),
    ]);
    const expired=await state.db.collection('crm-brokers').countDocuments({...authorizedFilter,status:'invited',invitationExpiresAt:{$lte:new Date()}});
    const leadCounts=await state.db.collection('central-leads').aggregate([
      {$match:{broker:{$exists:true},deletedAt:{$exists:false}}},{$lookup:{from:'crm-brokers',localField:'broker',foreignField:'_id',as:'brokerRecord',pipeline:[{$match:authorizedFilter}]}},
      {$match:{'brokerRecord.0':{$exists:true},...(brokerLeadScope(state.actor,state.objectId))}},
      {$group:{_id:'$priority',count:{$sum:1}}},
    ]).toArray();
    const inviterNames=await originalBrokerInviterNames(state.db,docs,state.objectId);
    const ids=docs.map(b=>b._id),ownLead=brokerLeadScope(state.actor,state.objectId);
    const perBroker=ids.length?await state.db.collection('central-leads').aggregate([{$match:{broker:{$in:ids},deletedAt:{$exists:false},...ownLead}},{$group:{_id:'$broker',count:{$sum:1}}}]).toArray():[];
    const countById=new Map(perBroker.map(row=>[String(row._id),row.count]));
    const ownershipCounts=state.actor.role==='team-leader'?{mine:await state.db.collection('crm-brokers').countDocuments({$and:[state.filter,selected,mine,{status:'registered'}]}),team:await state.db.collection('crm-brokers').countDocuments({$and:[state.filter,selected,teamBrokers,{status:'registered'}]})}:undefined;
    return Response.json({docs:docs.map(b=>{const publicBroker={...b};delete publicBroker.invitedBy;delete publicBroker.assignedSalesperson;return {...publicBroker,invitedByName:inviterNames.get(String(b._id))||'Unknown',totalLeads:countById.get(String(b._id))||0}}),total,page,counts,expired,leadCounts,ownershipCounts,gates:documentReleaseGates()},{headers});
  } catch {return Response.json({error:'Broker management is unavailable for this deployment'},{status:503,headers});}
}
export async function POST(request: Request) {
  if(!sameOrigin(request))return Response.json({error:'Same-origin request required'},{status:403,headers});
  try{
    const state=await brokerContext(request);if(!state)return Response.json({error:'Authentication required'},{status:401,headers});
    const raw=await request.text();if(raw.length>4000)return Response.json({error:'Form too large'},{status:413,headers});
    const parsed=inviteSchema.safeParse(JSON.parse(raw));if(!parsed.success)return Response.json({error:'Check name, agency, email and mobile number'},{status:400,headers});
    const mapping=parsed.data.ownership==='self'?await teamLeaderOwnBrokerAssignment(state):await brokerAssignment(state,parsed.data);if(!mapping)return Response.json({error:'Eligible office, team and broker owner required'},{status:403,headers});
    const existing=await state.db.collection('crm-brokers').find({$or:[{email:parsed.data.email},{phone:parsed.data.phone}]},{projection:{_id:1,email:1,phone:1,office:1,team:1,owner:1,assignedSalesperson:1,status:1,brokerId:1,revision:1,deletedAt:1}}).limit(2).toArray();
    if(existing.some(record=>record.deletedAt))return Response.json({error:'This contact is in the Recycle Bin. Ask a Super Admin to review or restore it.'},{status:409,headers});
    if(existing.length){const broker=existing[0];if(existing.length!==1||broker.email!==parsed.data.email||broker.phone!==parsed.data.phone||String(broker.office||'')!==String(mapping.office||'')||String(broker.team||'')!==String(mapping.team||'')||String(broker.assignedSalesperson||'')!==String(mapping.assignedSalesperson||'')||('owner' in mapping&&String(broker.owner||'')!==String(mapping.owner||''))||!['invited','in-progress'].includes(broker.status)||broker.brokerId)return Response.json({error:'This contact already has an application. Ask the assigned salesperson to review it.'},{status:409,headers});
      try{const result=await resendInvitation(state,String(broker._id),broker.revision,new URL(request.url).origin);return Response.json({id:String(broker._id),message:result.emailState==='failed'?'Existing application retained, but email delivery failed. Retry after one minute.':'Existing incomplete registration retained; a fresh invitation has been '+result.emailState+'.'},{headers});}catch{return Response.json({error:'Invitation was recently sent or the application changed. Refresh and retry after one minute.'},{status:409,headers})}}
    const id=await createInvitation(state,parsed.data,mapping,new URL(request.url).origin);
    return Response.json({id,message:'Invitation saved. See the email delivery status in the broker list.'},{status:201,headers});
  }catch(error){if(error && typeof error==='object' && 'code' in error && error.code===11000)return Response.json({error:'An application already exists. Open its details to resend if registration is incomplete.'},{status:409,headers});return Response.json({error:'Invitation unavailable. No email was sent.'},{status:503,headers});}
}
