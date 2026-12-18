import {isSuperAdmin} from '../crm/access';

type RecordData=Record<string,unknown>;
const date=(value:unknown)=>value instanceof Date?value.getTime():typeof value==='string'?Date.parse(value):NaN;
export class BrokerDeletionBlocked extends Error{}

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
