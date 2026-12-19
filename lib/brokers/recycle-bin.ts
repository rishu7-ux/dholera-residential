import {instantBrokerDeletionBlocker,approvedRegisteredBrokerDeletionPolicy} from './deletion';
import {isSuperAdmin} from '../crm/access';
import type {brokerContext} from './runtime';

type State=NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
export class BrokerRecycleError extends Error{}
const idPattern=/^[a-f\d]{24}$/i;
function requireAdmin(state:State){if(state.actor.active===false||!isSuperAdmin(state.actor))throw new BrokerRecycleError('Super Admin access required');}

/** Keep the original broker, private registration, documents, activities and lead links.
 * The existing unique contact and Broker ID indexes remain in force while recycled. */
export async function recycleBroker(state:State,id:string,revision:number,reason:string){
 requireAdmin(state);
 if(!idPattern.test(id)||!Number.isInteger(revision)||revision<0||reason.trim().length<10||reason.length>500)throw new BrokerRecycleError('Valid revision and reason of 10–500 characters required');
 const brokerId=state.objectId(id),actor=state.objectId(String(state.actor.id)),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const now=new Date();
  const broker=await state.db.collection('crm-brokers').findOneAndUpdate({_id:brokerId,revision,deletedAt:{$exists:false}},{$set:{deletedAt:now,deletedBy:actor,deletedReason:reason.trim(),updatedAt:now},$inc:{revision:1}},{session,returnDocument:'before'});
  if(!broker)throw new BrokerRecycleError('Broker changed or already recycled');
  // Revoking both invitation and active registration sessions prevents stale links.
  await state.db.collection('crm-broker-private').updateMany({broker:{$in:[brokerId,id]}},{$unset:{tokenHash:'',otpHash:'',sessionHash:'',tokenExpiresAt:'',otpExpiresAt:'',sessionExpiresAt:''}},{session});
  await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office,team:broker.team,actor,actorRole:'super-admin',type:'broker-recycled',details:{reason:reason.trim(),previousStatus:broker.status},createdAt:now,updatedAt:now},{session});
  return {ok:true};
 });}finally{await session.endSession();}
}

export async function restoreBroker(state:State,id:string,revision:number){
 requireAdmin(state);
 if(!idPattern.test(id)||!Number.isInteger(revision)||revision<0)throw new BrokerRecycleError('Valid broker and revision required');
 const brokerId=state.objectId(id),actor=state.objectId(String(state.actor.id)),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const broker=await state.db.collection('crm-brokers').findOne({_id:brokerId,revision,deletedAt:{$type:'date'}},{session});
  if(!broker)throw new BrokerRecycleError('Broker changed or is not in Recycle Bin');
  // No insert or overwrite: uniqueness is preserved by keeping the same document.
  const changed=await state.db.collection('crm-brokers').updateOne({_id:brokerId,revision,deletedAt:broker.deletedAt},{$unset:{deletedAt:'',deletedBy:'',deletedReason:''},$set:{updatedAt:new Date()},$inc:{revision:1}},{session});
  if(changed.modifiedCount!==1)throw new BrokerRecycleError('Broker changed during restore');
  await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office,team:broker.team,actor,actorRole:'super-admin',type:'broker-restored',details:{recycledAt:broker.deletedAt,previousStatus:broker.status},createdAt:new Date(),updatedAt:new Date()},{session});
  return {ok:true};
 });}finally{await session.endSession();}
}

/** Individually confirmed manual deletion of disposable recycled records only.
 * Existing retention, document, linked-lead and registered-broker policy is retained. */
export async function permanentlyDeleteRecycledBroker(state:State,id:string,input:{revision:number;confirmation:string;reason:string;disposable:boolean}){
 requireAdmin(state);
 if(!idPattern.test(id)||!Number.isInteger(input.revision)||input.revision<0||input.confirmation!=='DELETE'||input.disposable!==true||typeof input.reason!=='string'||input.reason.trim().length<10||input.reason.length>500)throw new BrokerRecycleError('Confirm a junk, fake or test record, type DELETE and provide a reason of 10–500 characters');
 const brokerId=state.objectId(id),actor=state.objectId(String(state.actor.id)),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const filter={_id:brokerId,revision:input.revision,deletedAt:{$type:'date'}};
  const broker=await state.db.collection('crm-brokers').findOne(filter,{session});
  if(!broker)throw new BrokerRecycleError('Broker changed or is no longer recycled. Refresh and try again');
  const reference={broker:{$in:[brokerId,id]}};
  const privateRecords=await state.db.collection('crm-broker-private').find(reference,{session}).toArray();
  const documents=await state.db.collection('crm-broker-documents').countDocuments(reference,{session});
  const leads=await state.db.collection('central-leads').countDocuments(reference,{session});
  for(const record of privateRecords.length?privateRecords:[null]){
   if([broker,record].some(value=>value?.retentionProtected!=null&&value.retentionProtected!==false))throw new BrokerRecycleError('Protected broker retention must be cleared before deletion.');
   const blocker=instantBrokerDeletionBlocker(broker,record,documents,leads,Date.now(),approvedRegisteredBrokerDeletionPolicy());
   if(blocker)throw new BrokerRecycleError(blocker);
  }
  const now=new Date();
  await state.db.collection('crm-broker-activities').insertOne({broker:brokerId,office:broker.office??null,team:broker.team??null,actor,actorRole:'super-admin',type:'broker-permanently-deleted',details:{reason:input.reason.trim(),previousStatus:broker.status,brokerId:broker.brokerId??null,assignedSalesperson:broker.assignedSalesperson??null,recycledAt:broker.deletedAt,classification:'junk-fake-test'},createdAt:now,updatedAt:now},{session});
  await state.db.collection('crm-broker-private').deleteMany(reference,{session});
  const result=await state.db.collection('crm-brokers').deleteOne(filter,{session});
  if(result.deletedCount!==1)throw new BrokerRecycleError('Broker changed. Refresh and try again');
  return {ok:true};
 });}finally{await session.endSession();}
}
