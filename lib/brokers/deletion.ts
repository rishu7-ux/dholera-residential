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
export function registeredBrokerDeletionAvailableToActor(actor:{role?:string|null;active?:boolean|null}|null,office:unknown,policy:RegisteredBrokerDeletionPolicy|null,now=Date.now()):boolean{
 return !!actor&&actor.active!==false&&isSuperAdmin(actor)&&registeredBrokerDeletionPermitted(office,policy,now);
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

/** Proposed extension only: company approval must explicitly cover live Atlas
 * ciphertext removal and separately retained backup copies before activation. */
export type BrokerDocumentDeletionPolicy={version:string;approvedBy:string;approvedAt:string;officeIds:string[];registrationPolicyVersion:string;deleteAtlasCiphertext:true;backupDisposition:'existing-approved-backup-retention'};
/** Company approval recorded 2026-12-04. Applies only to disposable Registered
 * brokers in the two verified offices. Existing backup retention still applies. */
export function approvedBrokerDocumentDeletionPolicy():BrokerDocumentDeletionPolicy|null{return {
 version:'broker-disposable-document-cascade-v1',
 approvedBy:'Rishu Mishra — Authorized Representative, Omana Projects',
 approvedAt:'2026-12-04T07:53:46.000Z',
 officeIds:['6b013381e8ea01522b1d5752','6b0133b5e8ea01522b1d575b'],
 registrationPolicyVersion:'broker-manual-disposable-registration-delete-v1',
 deleteAtlasCiphertext:true,
 backupDisposition:'existing-approved-backup-retention',
};}
export function brokerDocumentCascadeBlocker(broker:RecordData,documents:RecordData[],registrationPolicy:RegisteredBrokerDeletionPolicy|null,policy:BrokerDocumentDeletionPolicy|null,now=Date.now()):string|null{
 if(!documents.length)return null;
 if(!['registered','submitted'].includes(String(broker.status))||!registeredBrokerDeletionPermitted(broker.office,registrationPolicy,now))return 'This broker has retained documents and cannot be deleted.';
 if(!policy||!policy.version?.trim()||!policy.approvedBy?.trim()||!Number.isFinite(Date.parse(policy.approvedAt))||Date.parse(policy.approvedAt)>now||!Array.isArray(policy.officeIds)||!policy.officeIds.includes(String(broker.office))||policy.registrationPolicyVersion!==registrationPolicy?.version||policy.deleteAtlasCiphertext!==true||policy.backupDisposition!=='existing-approved-backup-retention')return 'Company approval for permanent deletion of associated broker documents is required.';
 for(const document of documents){
  if(document.legalHold!=null&&document.legalHold!==false||(document.retentionProtected!=null&&document.retentionProtected!==false))return 'A broker document is subject to legal hold or protected retention.';
  for(const field of ['mandatoryRetentionUntil','retentionUntil'])if(document[field]!=null){const until=date(document[field]);if(!Number.isFinite(until)||until>now)return 'Mandatory document retention has not ended.';}
  // Only the existing private Atlas storage is covered. Unknown/external storage
  // must never leave an orphaned sensitive object after a database-only delete.
  if(document.storageKey!==String(document._id)||document.encryptionVersion!==1||String(document.office)!==String(broker.office)||String(document.team)!==String(broker.team))return 'Document storage or office scope requires review before deletion.';
 }
 return null;
}

export function createInstantBrokerDeletion(loadPolicy:()=>RegisteredBrokerDeletionPolicy|null,loadDocumentPolicy:()=>BrokerDocumentDeletionPolicy|null=approvedBrokerDocumentDeletionPolicy){return async function deleteBrokerImmediately(state:State,id:string,revision:number){
 if(!isSuperAdmin(state.actor)||state.actor.active===false)throw new BrokerDeletionBlocked('Super Admin access required.');
 if(!/^[a-f\d]{24}$/i.test(id)||!Number.isInteger(revision)||revision<0)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
 const brokerId=state.objectId(id),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const broker=await state.db.collection('crm-brokers').findOne({_id:brokerId,revision},{session});
  if(!broker)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
  // Manual broker-linked lead creation locks this same revision in its transaction.
  // Lock it before reading leads so a concurrent creation cannot be missed.
  const locked=await state.db.collection('crm-brokers').updateOne({_id:brokerId,revision,status:broker.status},{$inc:{revision:1}},{session});
  if(locked.modifiedCount!==1)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
  const privateRecords=await state.db.collection('crm-broker-private').find({broker:{$in:[brokerId,id]}},{session,projection:{legalHold:1,retentionProtected:1,mandatoryRetentionUntil:1,retentionUntil:1}}).toArray();
  const documentFilter={broker:{$in:[brokerId,id]}};
  const documents=await state.db.collection('crm-broker-documents').find(documentFilter,{session,projection:{_id:1,office:1,team:1,storageKey:1,encryptionVersion:1,legalHold:1,retentionProtected:1,mandatoryRetentionUntil:1,retentionUntil:1}}).toArray();
  const leadFilter={broker:{$in:[brokerId,id]}};
  const leads=await state.db.collection('central-leads').find(leadFilter,{session,projection:{_id:1,broker:1,office:1,team:1,assignedSalesperson:1,brokerInvitedBy:1,legalHold:1,retentionProtected:1,mandatoryRetentionUntil:1,retentionUntil:1}}).toArray();
  const heldActivity=await state.db.collection('crm-broker-activities').countDocuments({broker:{$in:[brokerId,id]},legalHold:true},{session});
  if(heldActivity)throw new BrokerDeletionBlocked('Legal hold clearance is required before deletion.');
  for(const lead of leads){
   if(String(lead.office??'')!==String(broker.office??'')||String(lead.team??'')!==String(broker.team??''))throw new BrokerDeletionBlocked('A linked lead has a different office or team and requires review.');
   if((lead.legalHold!=null&&lead.legalHold!==false)||lead.retentionProtected===true)throw new BrokerDeletionBlocked('A linked lead is subject to a legal hold or protected retention.');
   for(const field of ['mandatoryRetentionUntil','retentionUntil'])if(lead[field]!=null){const until=date(lead[field]);if(!Number.isFinite(until)||until>Date.now())throw new BrokerDeletionBlocked('A linked lead has a mandatory retention restriction.');}
  }
  if(leads.length&&await state.db.collection('crm-activities').countDocuments({lead:{$in:leads.map(lead=>lead._id)},legalHold:true},{session}))throw new BrokerDeletionBlocked('A linked lead activity is subject to a legal hold.');
  const policy=loadPolicy(),documentPolicy=loadDocumentPolicy();
  const documentBlocked=brokerDocumentCascadeBlocker(broker,documents,policy,documentPolicy);
  if(documentBlocked)throw new BrokerDeletionBlocked(documentBlocked);
  for(const privateRecord of privateRecords.length?privateRecords:[null]){
   // Current lead links are removed below; historical link activities remain
   // immutable audit evidence and do not prevent an otherwise eligible delete.
   const blocked=instantBrokerDeletionBlocker(broker,privateRecord,0,0,Date.now(),policy);
   if(blocked)throw new BrokerDeletionBlocked(blocked);
  }
  const termination=['registered','submitted'].includes(String(broker.status));
  const now=new Date(),actor=state.objectId(String(state.actor.id));
  for(const lead of leads){
   const unlinked=await state.db.collection('central-leads').updateOne({_id:lead._id,broker:lead.broker},{$unset:{broker:''},$set:{brokerLastLinkedId:id,brokerLastLinkedCode:String(broker.brokerId||''),brokerLastLinkedName:String(broker.name||''),updatedAt:now}},{session});
   if(unlinked.modifiedCount!==1)throw new BrokerDeletionBlocked('A linked lead changed. Refresh and try again.');
   await state.db.collection('crm-activities').insertOne({lead:lead._id,office:lead.office??null,team:lead.team??null,assignedSalesperson:lead.assignedSalesperson,actor,event:'lead-updated',details:{actorRole:'super-admin',changes:[{field:'broker',from:id,to:null}],formerBrokerId:id,formerBrokerCode:String(broker.brokerId||''),formerBrokerName:String(broker.name||''),brokerInvitedBy:lead.brokerInvitedBy?String(lead.brokerInvitedBy):null,reason:'Broker deleted under approved policy; customer lead retained'},createdAt:now,updatedAt:now},{session});
  }
  if(leads.length)await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office,team:broker.team,actor,actorRole:'super-admin',type:'leads-unlinked',details:{count:leads.length,leadIds:leads.map(lead=>String(lead._id)),reason:'Broker deleted under approved policy'},createdAt:now,updatedAt:now},{session});
  const deleted=await state.db.collection('crm-brokers').deleteOne({_id:brokerId,revision:revision+1,status:broker.status,legalHold:{$in:[false,null]}},{session});
  if(deleted.deletedCount!==1)throw new BrokerDeletionBlocked('Broker changed. Refresh and try again.');
  if(documents.length){const removed=await state.db.collection('crm-broker-documents').deleteMany(documentFilter,{session});if(removed.deletedCount!==documents.length)throw new BrokerDeletionBlocked('Broker documents changed. Refresh and try again.');}
  await state.db.collection('crm-broker-private').deleteMany({broker:{$in:[brokerId,id]}},{session});
  if(termination&&!broker.relationshipTerminatedAt){
   await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office,team:broker.team,actor,actorRole:'super-admin',type:'relationship-terminated',details:{reason:'Super Admin confirmed junk, fake or test registration',policyVersion:policy!.version,policyApprovedBy:policy!.approvedBy,policyApprovedAt:policy!.approvedAt},createdAt:now,updatedAt:now},{session});
  }
  await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office,team:broker.team,actor,actorRole:'super-admin',type:'broker-deleted',details:{mode:'manual-immediate',unlinkedLeads:leads.length,...(documents.length?{deletedDocuments:documents.length,documentDeletionPolicyVersion:documentPolicy!.version,documentDeletionApprovedBy:documentPolicy!.approvedBy,documentDeletionApprovedAt:documentPolicy!.approvedAt,backupDisposition:documentPolicy!.backupDisposition}:{}),...(termination?{reason:'Super Admin confirmed junk, fake or test registration',policyVersion:policy!.version,policyApprovedBy:policy!.approvedBy,policyApprovedAt:policy!.approvedAt}: {})},createdAt:now,updatedAt:now},{session});
  return {ok:true};
 });}finally{await session.endSession()}
}}
export const deleteBrokerImmediately=createInstantBrokerDeletion(approvedRegisteredBrokerDeletionPolicy);
