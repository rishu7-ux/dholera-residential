import type {brokerContext} from '../brokers/runtime';
import {isSuperAdmin} from './access';
export type RecycleState=Pick<NonNullable<Awaited<ReturnType<typeof brokerContext>>>,'actor'|'db'|'client'|'objectId'>;
export class LeadRecycleError extends Error{}
export async function changeLeadRecycleState(state:RecycleState,id:string,action:'delete'|'restore',reason=''){
 if(state.actor.active===false||!isSuperAdmin(state.actor))throw new LeadRecycleError('Super Admin access required');
 if(!/^[a-f\d]{24}$/i.test(id)||!['delete','restore'].includes(action))throw new LeadRecycleError('Invalid action');
 if(action==='delete'&&(reason.trim().length<10||reason.length>500))throw new LeadRecycleError('Reason of 10–500 characters required');
 const leadId=state.objectId(id),actor=state.objectId(String(state.actor.id)),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const now=new Date(),filter={_id:leadId,deletedAt:action==='delete'?{$exists:false}:{$type:'date'}};
  const lead=await state.db.collection('central-leads').findOneAndUpdate(filter,action==='delete'?{$set:{deletedAt:now,deletedBy:actor,deletedReason:reason.trim(),updatedAt:now}}:{$unset:{deletedAt:'',deletedBy:'',deletedReason:''},$set:{updatedAt:now}},{session,returnDocument:'before'});
  if(!lead)throw new LeadRecycleError('Lead changed or action already completed');
  if(action==='delete')await state.db.collection('crm-assignment-notifications').updateMany({lead:leadId,status:'queued'},{$set:{status:'blocked',failureCode:'lead-recycled',updatedAt:now}},{session});
  await state.db.collection('crm-activities').insertOne({lead:leadId,office:lead.office??null,team:lead.team??null,assignedSalesperson:lead.assignedSalesperson??null,actor,event:action==='delete'?'lead-recycled':'lead-restored',details:{actorRole:'super-admin',...(action==='delete'?{reason:reason.trim()}:{recycledAt:lead.deletedAt})},createdAt:now,updatedAt:now},{session});
  return {ok:true};
 });}finally{await session.endSession();}
}

/** Manual, individually confirmed removal. Never called by retention or scheduled jobs. */
export async function permanentlyDeleteRecycledLead(state:RecycleState,id:string,input:{confirmation:string;reason:string;deletedAt:string;updatedAt:string}){
 if(state.actor.active===false||!isSuperAdmin(state.actor))throw new LeadRecycleError('Super Admin access required');
 if(!/^[a-f\d]{24}$/i.test(id)||input.confirmation!=='DELETE'||typeof input.reason!=='string'||input.reason.trim().length<10||input.reason.length>500)throw new LeadRecycleError('Type DELETE and provide a reason of 10–500 characters');
 const deletedAt=new Date(input.deletedAt),updatedAt=new Date(input.updatedAt);
 if(!Number.isFinite(deletedAt.getTime())||!Number.isFinite(updatedAt.getTime()))throw new LeadRecycleError('Refresh the Recycle Bin before deleting');
 const leadId=state.objectId(id),actor=state.objectId(String(state.actor.id)),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const leads=state.db.collection('central-leads');
  const lead=await leads.findOne({_id:leadId,deletedAt,updatedAt},{session});
  if(!lead)throw new LeadRecycleError('Lead changed or is no longer recycled. Refresh and try again');
  if(lead.legalHold||lead.retentionProtected||(lead.retentionUntil&&(!Number.isFinite(new Date(lead.retentionUntil).getTime())||new Date(lead.retentionUntil)>new Date())))throw new LeadRecycleError('This lead is protected from permanent deletion');
  const now=new Date();
  await state.db.collection('crm-assignment-notifications').updateMany({lead:leadId,status:'queued'},{$set:{status:'blocked',failureCode:'lead-permanently-deleted',updatedAt:now}},{session});
  await state.db.collection('crm-activities').insertOne({lead:leadId,office:lead.office??null,team:lead.team??null,assignedSalesperson:lead.assignedSalesperson??null,actor,event:'lead-permanently-deleted',details:{actorRole:'super-admin',reason:input.reason.trim(),recycledAt:deletedAt},createdAt:now,updatedAt:now},{session});
  const result=await leads.deleteOne({_id:leadId,deletedAt,updatedAt},{session});
  if(result.deletedCount!==1)throw new LeadRecycleError('Lead changed. Refresh and try again');
  return {ok:true};
 });}finally{await session.endSession();}
}
