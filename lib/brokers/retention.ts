/** No default policy periods. Company approval and a separate exact-plan permit
 * are both required. Never deletes brokers, leads, activities or user records.
 */
import {createHash} from 'node:crypto';
import {z} from 'zod';
import type {brokerDatabase} from './runtime';

const categories=['expired-invitation','draft','rejected','terminated','replaced','unsafe'] as const;
export const brokerRetentionPolicySchema=z.object({
 version:z.string().trim().min(1),approvedBy:z.string().trim().min(1),approvedAt:z.iso.datetime(),
 rules:z.record(z.enum(categories),z.number().int().min(0).max(36500).nullable()),
 // Company must explicitly approve how retained backup copies and legal holds
 // are handled; live-ciphertext purging is not evidence of backup erasure.
 backupDispositionReference:z.string().min(1),legalHoldProcedureReference:z.string().min(1),
}).strict().superRefine((policy,ctx)=>{for(const category of categories)if(!(category in policy.rules))ctx.addIssue({code:'custom',message:'Every lifecycle category requires an explicit rule or null'});});
export type BrokerRetentionPolicy=z.infer<typeof brokerRetentionPolicySchema>;
type RecordData=Record<string,unknown>;
/** No company rule or policy approval is inferred from the draft PDFs. */
export function approvedBrokerRetentionPolicy():BrokerRetentionPolicy|null{return null;}
const stamp=(value:unknown)=>value instanceof Date?value.getTime():typeof value==='string'?Date.parse(value):NaN;
export function retentionDue(document:RecordData,broker:RecordData,policy:BrokerRetentionPolicy|null,now=new Date()){
 if(!policy||!brokerRetentionPolicySchema.safeParse(policy).success||Date.parse(policy.approvedAt)>now.getTime()||document.retentionPurgedAt)return null;
 // A record with unknown hold state is not purgeable. Adoption/backfill of hold
 // controls requires its own approval; no existing metadata is silently rewritten.
 if(broker.legalHold!==false||document.legalHold!==false)return null;
 let category:typeof categories[number]|undefined,anchor:unknown;
 if(document.current===false&&document.replacedAt){category='replaced';anchor=document.replacedAt;}
 else if(['infected','failed'].includes(String(document.scanStatus))){category='unsafe';anchor=document.updatedAt;}
 else if(broker.status==='rejected'){category='rejected';anchor=broker.decidedAt;}
 else if(broker.status==='approved'&&broker.relationshipTerminatedAt){category='terminated';anchor=broker.relationshipTerminatedAt;}
 else if(broker.status==='invited'){category='expired-invitation';anchor=broker.invitationExpiresAt;}
 else if(['in-progress','correction-required'].includes(String(broker.status))){category='draft';anchor=broker.updatedAt;}
 if(!category||policy.rules[category]===null)return null;
 const started=stamp(anchor),days=policy.rules[category];
 if(!Number.isFinite(started)||days==null||started>now.getTime())return null;
 const due=started+days*86400000;
 return due<=now.getTime()?{category,dueAt:new Date(due).toISOString(),policyVersion:policy.version}:null;
}
export function assertRetainedDocumentReadable(document:RecordData,broker:RecordData){
 if(document.retentionPurgedAt||retentionDue(document,broker,approvedBrokerRetentionPolicy()))throw Error('Document unavailable under retention policy');
}
export type RetentionPlan={brokerId:string;documentId:string;policyVersion:string;sha256:string;documentUpdatedAt:string;brokerUpdatedAt:string;brokerRevision:number;category:string;dueAt:string};
function planForPolicy(document:RecordData,broker:RecordData,policy:BrokerRetentionPolicy|null,now=new Date()):RetentionPlan|null{
 const due=retentionDue(document,broker,policy,now);
 if(!due||!Number.isInteger(broker.revision)||typeof document.sha256!=='string'||!/^[a-f\d]{64}$/.test(document.sha256)||!Number.isFinite(stamp(document.updatedAt))||!Number.isFinite(stamp(broker.updatedAt)))return null;
 return {brokerId:String(broker._id),documentId:String(document._id),sha256:document.sha256,documentUpdatedAt:new Date(stamp(document.updatedAt)).toISOString(),brokerUpdatedAt:new Date(stamp(broker.updatedAt)).toISOString(),brokerRevision:Number(broker.revision),...due};
}
export const retentionPlanHash=(plan:RetentionPlan)=>createHash('sha256').update(JSON.stringify(plan)).digest('hex');
type State=Awaited<ReturnType<typeof brokerDatabase>>;
type Permit={actor:{id:string;role:string;active:boolean};planHash:string;approvedBy:string;expiresAt:string};
/** Dependency injection permits memory-only fixture tests; runtime must use the
 * exported approved-policy operations below, never request/body configuration. */
export function createBrokerRetentionOperations(loadApprovedPolicy:()=>BrokerRetentionPolicy|null){
 return {prepare:(document:RecordData,broker:RecordData,now=new Date())=>planForPolicy(document,broker,loadApprovedPolicy(),now),execute:async(state:State,plan:RetentionPlan,permit:Permit)=>{
 const policy=loadApprovedPolicy(),now=new Date();
 if(!policy||permit.actor.role!=='super-admin'||permit.actor.active!==true||!permit.approvedBy.trim()||permit.planHash!==retentionPlanHash(plan)||!Number.isFinite(Date.parse(permit.expiresAt))||Date.parse(permit.expiresAt)<=now.getTime()||Date.parse(permit.expiresAt)>now.getTime()+3600000)throw Error('Approved retention policy and current exact-plan authorization required');
 if(![plan.brokerId,plan.documentId,permit.actor.id].every(id=>/^[a-f\d]{24}$/i.test(id)))throw Error('Invalid retention identity');
 const session=state.client.startSession();try{return await session.withTransaction(async()=>{
  const broker=await state.db.collection('crm-brokers').findOne({_id:state.objectId(plan.brokerId)},{session});
  const doc=await state.db.collection('crm-broker-documents').findOne({_id:state.objectId(plan.documentId),broker:state.objectId(plan.brokerId)},{session});
  if(!broker||!doc)throw Error('Retention record unavailable');
  const fresh=planForPolicy(doc,broker,loadApprovedPolicy(),new Date());if(!fresh||retentionPlanHash(fresh)!==permit.planHash)throw Error('Retention state changed or legal hold applies');
  const locked=await state.db.collection('crm-brokers').updateOne({_id:broker._id,revision:plan.brokerRevision,updatedAt:broker.updatedAt,legalHold:false},{$inc:{retentionSerial:1}},{session});
  if(locked.matchedCount!==1)throw Error('Broker changed during retention');
  const changed=await state.db.collection('crm-broker-documents').updateOne({_id:doc._id,broker:broker._id,sha256:plan.sha256,updatedAt:doc.updatedAt,legalHold:false,retentionPurgedAt:{$exists:false}},{$unset:{encrypted:'',nonce:'',tag:''},$set:{retentionPurgedAt:now,retentionPolicyVersion:policy.version,updatedAt:now}},{session});
  if(changed.modifiedCount!==1)throw Error('Document changed during retention');
  await state.db.collection('crm-broker-activities').insertOne({broker:broker._id,office:broker.office,team:broker.team,actor:state.objectId(permit.actor.id),actorRole:'super-admin',type:'document-retention-purged',details:{document:plan.documentId,policyVersion:policy.version,category:plan.category,planHash:permit.planHash},createdAt:now,updatedAt:now},{session});
  return {purged:1};
 });}finally{await session.endSession();}
 }};
}
const runtimeRetention=createBrokerRetentionOperations(approvedBrokerRetentionPolicy);
export const prepareRetentionPlan=runtimeRetention.prepare;
export const executeRetentionPlan=runtimeRetention.execute;
