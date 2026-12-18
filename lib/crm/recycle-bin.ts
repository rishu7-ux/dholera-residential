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
