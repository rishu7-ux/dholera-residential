import {isSuperAdmin} from '../crm/access';
import type {brokerContext} from './runtime';

type State=NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
type Loader=(request:Request)=>Promise<Pick<State,'actor'|'db'>|null>;
type Office='noida'|'ahmedabad';
type Bucket={total:number;conditionallyEligible:number;blocked:number;byStatus:Record<string,number>;blockers:Record<string,number>};
type Snapshot={office:unknown;status:unknown;legalHold:unknown;revision:unknown;brokerId:unknown;submittedAt:unknown;invitationExpiresAt:unknown;updatedAt:unknown;relationshipTerminatedAt:unknown;hasDraft:boolean;hasDocument:boolean;hasLead:boolean;hasLinkedActivity:boolean;hasActivityHold:boolean};

const duration=48*60*60*1000;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const timestamp=(value:unknown)=>value instanceof Date?value.getTime():typeof value==='string'?Date.parse(value):NaN;
const bucket=():Bucket=>({total:0,conditionallyEligible:0,blocked:0,byStatus:{},blockers:{}});

/** Business eligibility only. This never approves a retention policy or writes. */
export function brokerDryRunBlockers(row:Snapshot,now=Date.now()):string[]{
 const reasons:string[]=[];
 if(row.legalHold!==false)reasons.push(row.legalHold===true?'legal-hold':'hold-clearance-unknown');
 if(row.hasDocument)reasons.push('retained-document');
 if(row.hasLead||row.hasLinkedActivity)reasons.push('linked-customer-lead');
 if(row.hasActivityHold)reasons.push('activity-legal-hold');
 if(!Number.isInteger(row.revision)||Number(row.revision)<0)reasons.push('revision-unavailable');
 let anchor:unknown;
 if(row.status==='invited'){
  if(row.brokerId||row.submittedAt)reasons.push('lifecycle-conflict');
  if(row.hasDraft)reasons.push('saved-registration-draft');
  anchor=row.invitationExpiresAt;
 }else if(row.status==='in-progress'){
  if(row.brokerId||row.submittedAt)reasons.push('lifecycle-conflict');
  anchor=row.updatedAt;
 }else if(row.status==='registered'){
  if(!row.relationshipTerminatedAt)reasons.push('active-registered-broker');
  if(!row.brokerId)reasons.push('broker-id-unavailable');
  anchor=row.relationshipTerminatedAt;
 }else reasons.push('status-out-of-scope');
 if(['invited','in-progress','registered'].includes(String(row.status))&&!(row.status==='registered'&&!row.relationshipTerminatedAt)){
  const started=timestamp(anchor);
  if(!Number.isFinite(started))reasons.push('retention-start-unavailable');
  else if(started+duration>now)reasons.push('within-48-hours');
 }
 return reasons;
}

function count(bucketValue:Bucket,status:string,reasons:string[]){
 bucketValue.total++;
 bucketValue.byStatus[status]=(bucketValue.byStatus[status]||0)+1;
 if(!reasons.length)bucketValue.conditionallyEligible++;
 else{bucketValue.blocked++;for(const reason of reasons)bucketValue.blockers[reason]=(bucketValue.blockers[reason]||0)+1;}
}

/** Fixed aggregation: no request-supplied pipeline, identifiers or personal fields in the response. */
export async function brokerRetentionDryRun(state:Pick<State,'db'>,selected:'all'|Office='all',now=new Date()){
 const offices=await state.db.collection('crm-offices').find({code:{$in:['noida','ahmedabad']},active:true},{projection:{_id:1,code:1}}).toArray();
 if(offices.length!==2||new Set(offices.map(office=>office.code)).size!==2)throw Error('Expected active CRM offices unavailable');
 const included=offices.filter(office=>selected==='all'||office.code===selected);
 const codes=new Map(included.map(office=>[String(office._id),office.code as Office]));
 const pipeline=[
  {$match:{office:{$in:included.map(office=>office._id)}}},
  {$lookup:{from:'crm-broker-private',localField:'_id',foreignField:'broker',pipeline:[{$project:{draft:1}}],as:'privateRecord'}},
  {$lookup:{from:'crm-broker-documents',localField:'_id',foreignField:'broker',pipeline:[{$limit:1},{$project:{_id:1}}],as:'documents'}},
  {$lookup:{from:'central-leads',localField:'_id',foreignField:'broker',pipeline:[{$limit:1},{$project:{_id:1}}],as:'objectLeads'}},
  {$set:{brokerIdString:{$toString:'$_id'}}},
  {$lookup:{from:'central-leads',localField:'brokerIdString',foreignField:'broker',pipeline:[{$limit:1},{$project:{_id:1}}],as:'stringLeads'}},
  {$lookup:{from:'crm-broker-activities',localField:'_id',foreignField:'broker',pipeline:[{$match:{$or:[{legalHold:true},{type:'lead-linked'}]}},{$project:{legalHold:1,type:1}}],as:'protectedActivities'}},
  {$project:{_id:0,office:1,status:1,legalHold:1,revision:1,brokerId:1,submittedAt:1,invitationExpiresAt:1,updatedAt:1,relationshipTerminatedAt:1,
   hasDraft:{$gt:[{$size:{$objectToArray:{$ifNull:[{$arrayElemAt:['$privateRecord.draft',0]},{}]}}},0]},
   hasDocument:{$gt:[{$size:'$documents'},0]},hasLead:{$gt:[{$add:[{$size:'$objectLeads'},{$size:'$stringLeads'}]},0]},
   hasLinkedActivity:{$in:['lead-linked','$protectedActivities.type']},hasActivityHold:{$in:[true,'$protectedActivities.legalHold']}}},
 ];
 const report={version:'broker-retention-dry-run-v1',generatedAt:now.toISOString(),policyApproved:false,execution:'read-only',periodHours:48,offices:{noida:bucket(),ahmedabad:bucket()},total:bucket()};
 const cursor=state.db.collection('crm-brokers').aggregate<Snapshot>(pipeline,{maxTimeMS:20_000,allowDiskUse:false,batchSize:50});
 for await(const row of cursor){
  const code=codes.get(String(row.office));if(!code)throw Error('Broker office outside selected scope');
  const status=typeof row.status==='string'&&['invited','in-progress','registered','submitted','approved','rejected','correction-required'].includes(row.status)?row.status:'other';
  const reasons=brokerDryRunBlockers(row,now.getTime());
  count(report.offices[code],status,reasons);count(report.total,status,reasons);
 }
 if(selected!=='all')report.offices[selected==='noida'?'ahmedabad':'noida']=bucket();
 return report;
}

export async function handleBrokerRetentionDryRun(request:Request,loadContext:Loader):Promise<Response>{
 try{
  const state=await loadContext(request);
  if(!state)return Response.json({error:'Authentication required'},{status:401,headers});
  if(state.actor.active===false||!isSuperAdmin(state.actor))return Response.json({error:'Super Admin access required'},{status:403,headers});
  const office=new URL(request.url).searchParams.get('office')||'all';
  if(!['all','noida','ahmedabad'].includes(office))return Response.json({error:'Invalid office'},{status:400,headers});
  return Response.json(await brokerRetentionDryRun(state,office as 'all'|Office),{headers});
 }catch{return Response.json({error:'Retention report unavailable'},{status:503,headers});}
}
