import type {brokerContext} from './runtime';
import {isSuperAdmin} from '../crm/access';
import {approvedBrokerRetentionPolicy,brokerRetentionPolicySchema,type BrokerRetentionPolicy} from './retention';

type State=NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
type DatabaseState=Pick<State,'db'|'client'|'objectId'>;
type RecordData=Record<string,unknown>;
const day=86400000;
const date=(value:unknown)=>value instanceof Date?value.getTime():typeof value==='string'?Date.parse(value):NaN;
export class BrokerDeletionBlocked extends Error{}

/** The broker and private record can be removed only after an approved clock
 * expires. Activity history is retained separately and is never purged here. */
export function brokerDeletionBlocker(broker:RecordData,privateRecord:RecordData|null,documentCount:number,leadCount:number,_latestActivity:RecordData|null,policy:BrokerRetentionPolicy|null,now=Date.now()):string|null{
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
 return null;
}

export function createBrokerDeletionOperation(loadPolicy:()=>BrokerRetentionPolicy|null,system=false){return async function deleteEligibleBrokerWithPolicy(state:State|DatabaseState,id:string,revision:number){
 if(!system&&(!('actor' in state)||!isSuperAdmin(state.actor)||state.actor.active===false))throw new BrokerDeletionBlocked('Super Admin access required.');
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
  const heldActivity=await state.db.collection('crm-broker-activities').countDocuments({broker:brokerId,legalHold:true},{session});
  if(heldActivity)throw new BrokerDeletionBlocked('Legal hold clearance is required before deletion.');
  const blocked=brokerDeletionBlocker(broker,privateRecord,documentCount,leadCount+linkedActivity,null,policy);
  if(blocked)throw new BrokerDeletionBlocked(blocked);
  const deleted=await state.db.collection('crm-brokers').deleteOne({_id:brokerId,revision,status:broker.status,legalHold:false},{session});
  if(deleted.deletedCount!==1)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
  await state.db.collection('crm-broker-private').deleteMany({broker:brokerId},{session});
  // Preserve existing activity history for its separately approved period.
  await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office,team:broker.team,actorRole:system?'system':'super-admin',type:system?'broker-auto-deleted':'broker-deleted',details:{policyVersion:policy.version},createdAt:new Date(),updatedAt:new Date()},{session});
  return {ok:true};
 });}finally{await session.endSession()}
}}
export const deleteEligibleBroker=createBrokerDeletionOperation(approvedBrokerRetentionPolicy);

/** Registration deletion requires a separately approved company exception.
 * No approval is inferred from a deployment request or supplied by the client.
 * Automatic cleanup and document retention never use this exception. */
export type RegisteredBrokerDeletionPolicy={version:string;approvedBy:string;approvedAt:string;officeIds:string[];purpose:'junk-fake-test';confirmationIsClassification:true};
/** Explicit company confirmation recorded 2026-12-04 under Rishu Mishra's
 * recorded Omana Projects delegation. Super Admin confirmation classifies the
 * selected registration as junk, fake or test; genuine relationships are excluded.
 * This exception never clears holds, documents, linked leads or retention dates. */
export function approvedRegisteredBrokerDeletionPolicy():RegisteredBrokerDeletionPolicy|null{return {
 version:'broker-manual-disposable-registration-delete-v1',
 approvedBy:'Rishu Mishra — Authorized Representative, Omana Projects',
 approvedAt:'2026-12-04T07:26:25.000Z',
 officeIds:['6b013381e8ea01522b1d5752','6b0133b5e8ea01522b1d575b'],
 purpose:'junk-fake-test',confirmationIsClassification:true,
};}
export function registeredBrokerDeletionPermitted(office:unknown,policy:RegisteredBrokerDeletionPolicy|null,now=Date.now()):boolean{
 return !!policy&&typeof policy.version==='string'&&!!policy.version.trim()&&typeof policy.approvedBy==='string'&&!!policy.approvedBy.trim()&&Number.isFinite(Date.parse(policy.approvedAt))&&Date.parse(policy.approvedAt)<=now&&policy.purpose==='junk-fake-test'&&policy.confirmationIsClassification===true&&Array.isArray(policy.officeIds)&&policy.officeIds.length>0&&policy.officeIds.every(id=>/^[a-f\d]{24}$/i.test(id))&&policy.officeIds.includes(String(office));
}
export function instantBrokerDeletionBlocker(broker:RecordData,privateRecord:RecordData|null,documentCount:number,leadCount:number,now=Date.now(),policy:RegisteredBrokerDeletionPolicy|null=null):string|null{
 // Invitations created before the retention feature have no legalHold field.
 // Treat only an absent field or an explicit false as clear; reject any
 // positive or malformed hold value, including holds on private records.
 if((broker.legalHold!=null&&broker.legalHold!==false)||(privateRecord?.legalHold!=null&&privateRecord.legalHold!==false)||broker.retentionProtected===true||privateRecord?.retentionProtected===true)return 'Legal hold or retention clearance is required before deletion.';
 if(documentCount>0)return 'This broker has retained documents and cannot be deleted.';
 if(leadCount>0)return 'This broker has linked customer leads and cannot be deleted.';
 for(const record of [broker,privateRecord])for(const field of ['mandatoryRetentionUntil','retentionUntil']){
  if(record?.[field]!=null){const until=date(record[field]);if(!Number.isFinite(until)||until>now)return 'Mandatory retention has not been cleared for this broker.';}
 }
 if(['registered','submitted'].includes(String(broker.status))){
  if(broker.relationshipTerminatedAt!=null){const terminated=date(broker.relationshipTerminatedAt);if(!Number.isFinite(terminated)||terminated>now)return 'The relationship termination record requires review before deletion.';}
  if(!registeredBrokerDeletionPermitted(broker.office,policy,now))return 'Company approval for confirmation-only deletion of junk, fake or test registrations is required for this office.';
  return null;
 }
 if(!['invited','in-progress'].includes(String(broker.status))||broker.brokerId||broker.submittedAt)return 'This broker lifecycle is not eligible for immediate deletion.';
 return null;
}

export function createInstantBrokerDeletion(loadPolicy:()=>RegisteredBrokerDeletionPolicy|null){return async function deleteBrokerImmediately(state:State,id:string,revision:number){
 if(!isSuperAdmin(state.actor)||state.actor.active===false)throw new BrokerDeletionBlocked('Super Admin access required.');
 if(!/^[a-f\d]{24}$/i.test(id)||!Number.isInteger(revision)||revision<0)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
 const brokerId=state.objectId(id),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const broker=await state.db.collection('crm-brokers').findOne({_id:brokerId,revision},{session});
  if(!broker)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
  const privateRecord=await state.db.collection('crm-broker-private').findOne({broker:brokerId},{session,projection:{legalHold:1,retentionProtected:1,mandatoryRetentionUntil:1,retentionUntil:1}});
  const documentCount=await state.db.collection('crm-broker-documents').countDocuments({broker:brokerId},{session});
  const leadCount=await state.db.collection('central-leads').countDocuments({broker:{$in:[brokerId,id]}},{session});
  const linkedActivity=await state.db.collection('crm-broker-activities').countDocuments({broker:brokerId,type:'lead-linked'},{session});
  const heldActivity=await state.db.collection('crm-broker-activities').countDocuments({broker:brokerId,legalHold:true},{session});
  if(heldActivity)throw new BrokerDeletionBlocked('Legal hold clearance is required before deletion.');
  const policy=loadPolicy();
  const blocked=instantBrokerDeletionBlocker(broker,privateRecord,documentCount,leadCount+linkedActivity,Date.now(),policy);
  if(blocked)throw new BrokerDeletionBlocked(blocked);
  const termination=['registered','submitted'].includes(String(broker.status));
  const deleted=await state.db.collection('crm-brokers').deleteOne({_id:brokerId,revision,status:broker.status,legalHold:{$in:[false,null]}},{session});
  if(deleted.deletedCount!==1)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
  await state.db.collection('crm-broker-private').deleteMany({broker:brokerId},{session});
  const now=new Date();
  const actor=state.objectId(String(state.actor.id));
  if(termination&&!broker.relationshipTerminatedAt){
   await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office,team:broker.team,actor,actorRole:'super-admin',type:'relationship-terminated',details:{reason:'Super Admin confirmed junk, fake or test registration',policyVersion:policy!.version,policyApprovedBy:policy!.approvedBy,policyApprovedAt:policy!.approvedAt},createdAt:now,updatedAt:now},{session});
  }
  await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office,team:broker.team,actor,actorRole:'super-admin',type:'broker-deleted',details:{mode:'manual-immediate',...(termination?{reason:'Super Admin confirmed junk, fake or test registration',policyVersion:policy!.version,policyApprovedBy:policy!.approvedBy,policyApprovedAt:policy!.approvedAt}: {})},createdAt:now,updatedAt:now},{session});
  return {ok:true};
 });}finally{await session.endSession()}
}}
export const deleteBrokerImmediately=createInstantBrokerDeletion(approvedRegisteredBrokerDeletionPolicy);
