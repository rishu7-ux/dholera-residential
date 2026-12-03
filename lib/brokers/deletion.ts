import type {brokerContext} from './runtime';
import {isSuperAdmin} from '../crm/access';
import {approvedBrokerRetentionPolicy,brokerRetentionPolicySchema,type BrokerRetentionPolicy} from './retention';

type State=NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
type RecordData=Record<string,unknown>;
const day=86400000;
const date=(value:unknown)=>value instanceof Date?value.getTime():typeof value==='string'?Date.parse(value):NaN;
export class BrokerDeletionBlocked extends Error{}

/** No broker is deleted without an approved retention policy, explicit hold
 * clearance, and expiry of both record and content-free audit retention. */
export function brokerDeletionBlocker(broker:RecordData,privateRecord:RecordData|null,documentCount:number,leadCount:number,latestActivity:RecordData|null,policy:BrokerRetentionPolicy|null,now=Date.now()):string|null{
 if(!policy||!brokerRetentionPolicySchema.safeParse(policy).success||Date.parse(policy.approvedAt)>now)return 'Deletion is unavailable until an approved retention policy is active.';
 if(broker.legalHold!==false)return 'Legal hold clearance is required before deletion.';
 if(documentCount>0)return 'This broker has retained documents and cannot be deleted.';
 if(leadCount>0)return 'This broker has linked customer leads and cannot be deleted.';
 let anchor:unknown,category:'expired-invitation'|'draft'|'terminated';
 if(broker.status==='invited'&&!broker.brokerId&&!broker.submittedAt){category='expired-invitation';anchor=broker.invitationExpiresAt;if(privateRecord?.draft&&Object.keys(privateRecord.draft as RecordData).length)return 'This invitation contains a saved registration draft; review it as an in-progress application.';}
 else if(broker.status==='in-progress'&&!broker.brokerId&&!broker.submittedAt){category='draft';anchor=broker.updatedAt;}
 else if(broker.status==='registered'&&broker.brokerId&&broker.relationshipTerminatedAt){category='terminated';anchor=broker.relationshipTerminatedAt;}
 else return 'Active or registered brokers cannot be deleted before documented termination and retention clearance.';
 const days=policy.rules[category],started=date(anchor);
 if(days==null||!Number.isInteger(days)||!Number.isFinite(started)||started+days*day>now)return `The ${category} retention period has not ended.`;
 const activity=date(latestActivity?.createdAt);
 if(!Number.isFinite(activity)||activity+365*day>now)return 'The activity retention period has not ended.';
 return null;
}

export function createBrokerDeletionOperation(loadPolicy:()=>BrokerRetentionPolicy|null){return async function deleteEligibleBrokerWithPolicy(state:State,id:string,revision:number){
 if(!isSuperAdmin(state.actor)||state.actor.active===false)throw new BrokerDeletionBlocked('Super Admin access required.');
 if(!/^[a-f\d]{24}$/i.test(id)||!Number.isInteger(revision)||revision<0)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
 const policy=loadPolicy();if(!policy)throw new BrokerDeletionBlocked('Deletion is unavailable until an approved retention policy is active.');
 const brokerId=state.objectId(id),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const broker=await state.db.collection('crm-brokers').findOne({_id:brokerId,revision},{session});
  if(!broker)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
  // A MongoDB transaction must not run parallel operations on one session.
  const privateRecord=await state.db.collection('crm-broker-private').findOne({broker:brokerId},{session,projection:{draft:1}});
  const documentCount=await state.db.collection('crm-broker-documents').countDocuments({broker:brokerId},{session});
  const leadCount=await state.db.collection('central-leads').countDocuments({broker:{$in:[brokerId,id]}},{session});
  const linkedActivity=await state.db.collection('crm-broker-activities').countDocuments({broker:brokerId,type:'lead-linked'},{session});
  const latestActivity=await state.db.collection('crm-broker-activities').findOne({broker:brokerId},{session,sort:{createdAt:-1,_id:-1},projection:{createdAt:1}});
  const heldActivity=await state.db.collection('crm-broker-activities').countDocuments({broker:brokerId,legalHold:true},{session});
  if(heldActivity)throw new BrokerDeletionBlocked('Legal hold clearance is required before deletion.');
  const blocked=brokerDeletionBlocker(broker,privateRecord,documentCount,leadCount+linkedActivity,latestActivity,policy);
  if(blocked)throw new BrokerDeletionBlocked(blocked);
  const deleted=await state.db.collection('crm-brokers').deleteOne({_id:brokerId,revision,status:broker.status,legalHold:false},{session});
  if(deleted.deletedCount!==1)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
  await state.db.collection('crm-broker-private').deleteMany({broker:brokerId},{session});
  await state.db.collection('crm-broker-activities').deleteMany({broker:brokerId},{session});
  return {ok:true};
 });}finally{await session.endSession()}
}}
export const deleteEligibleBroker=createBrokerDeletionOperation(approvedBrokerRetentionPolicy);
