import type { brokerContext } from './runtime';
import { brokerAssignment } from './runtime';
import { canVerify } from './policy';
type State=NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
export const requiredDocuments = ['signed-form','incorporation','identity','pan','cancelled-cheque','gst'] as const;
export function approvalReady(documents:{kind:string;scanStatus:string;verifiedBy?:unknown;verifiedRole?:string;sha256?:string;scanSha256?:string;verifiedSha256?:string;current?:boolean}[],required:readonly string[],gates:Record<string,boolean>){
 return required.length>0 && Object.values(gates).every(Boolean) && required.every(kind=>documents.some(d=>d.kind===kind&&d.current===true&&d.scanStatus==='clean'&&!!d.verifiedBy&&['team-leader','super-admin'].includes(d.verifiedRole||'')&&typeof d.sha256==='string'&&/^[a-f\d]{64}$/.test(d.sha256)&&d.scanSha256===d.sha256&&d.verifiedSha256===d.sha256));
}
/** Retired workflow: legacy records/history stay intact, no new decisions are permitted. */
export async function brokerDecision(..._legacyArguments:unknown[]):Promise<never>{
 void _legacyArguments;
 throw Error('Broker registration uses submission only; approval, rejection and correction actions are unavailable');
}
export async function reassignBroker(state:State,id:string,revision:number,target:{office?:string;team?:string;assignedSalesperson?:string}){
 if(!canVerify(state.actor))throw Error('Reassignment access denied');const mapping=await brokerAssignment(state,target);if(!mapping)throw Error('Eligible team member required');
 const session=state.client.startSession();try{await session.withTransaction(async()=>{
 const b=await state.db.collection('crm-brokers').findOneAndUpdate({...state.filter,_id:state.objectId(id),revision},{$set:{...mapping,updatedAt:new Date()},$inc:{revision:1}},{session,returnDocument:'before'});if(!b)throw Error('Application changed or access denied');
 await state.db.collection('crm-broker-activities').insertOne({broker:b._id,office:mapping.office,team:mapping.team,actor:state.objectId(String(state.actor.id)),actorRole:state.actor.role||'super-admin',type:'reassigned',details:{from:String(b.assignedSalesperson),to:String(mapping.assignedSalesperson)},createdAt:new Date(),updatedAt:new Date()},{session});
 });}finally{await session.endSession()}
}
