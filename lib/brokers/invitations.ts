import type { brokerContext } from './runtime';
import { deliverBrokerMessage, brokerRegistrationLink, type BrokerDelivery } from './mail';
import { invitation } from './policy';
import {brokerTtlPlan} from './index-protection';
type State = NonNullable<Awaited<ReturnType<typeof brokerContext>>>;

/** Atomic duplicate checks require these unique indexes before enabling invitation writes. */
export async function invitationIndexesReady(state: State) {
  const indexes = await state.db.collection('crm-brokers').indexes();
  const privateIndexes = await state.db.collection('crm-broker-private').indexes();
  if(brokerTtlPlan({'crm-brokers':indexes,'crm-broker-private':privateIndexes}).length)throw Error('Broker data TTL index requires removal before invitations can be saved safely');
  return ['email','phone'].every(field => indexes.some(i => i.unique === true && Object.keys(i.key).length === 1 && i.key[field] === 1));
}
export async function createInvitation(state: State, input: {name:string;agencyName:string;email:string;phone:string}, mapping: {office: ReturnType<State['objectId']>|null;team:ReturnType<State['objectId']>|null;assignedSalesperson:ReturnType<State['objectId']>|null;owner?:ReturnType<State['objectId']>}, origin: string, deliver: BrokerDelivery = deliverBrokerMessage) {
  if(!await invitationIndexesReady(state)) throw Error('Broker duplicate-protection indexes unavailable');
  const token=invitation(), now=new Date();
  const session=state.client.startSession(); let brokerId='';
  try {await session.withTransaction(async()=>{
    const result=await state.db.collection('crm-brokers').insertOne({...input,...mapping,invitedBy:mapping.owner||mapping.assignedSalesperson,status:'invited',emailState:'queued',legalHold:false,invitationExpiresAt:token.expiresAt,revision:0,createdAt:now,updatedAt:now},{session});
    brokerId=String(result.insertedId);
    await state.db.collection('crm-broker-private').insertOne({broker:result.insertedId,tokenHash:token.tokenHash,tokenExpiresAt:token.expiresAt,failedAttempts:0,createdAt:now,updatedAt:now},{session});
    await state.db.collection('crm-broker-activities').insertOne({broker:result.insertedId,actor:state.objectId(String(state.actor.id)),actorRole:state.actor.role||'super-admin',office:mapping.office,team:mapping.team,type:'invitation-created',createdAt:now,updatedAt:now},{session});
  });}finally{await session.endSession()}
  const emailState=await deliver({to:input.email,kind:'invitation',value:brokerRegistrationLink(origin,token.token)});
  await state.db.collection('crm-brokers').updateOne({_id:state.objectId(brokerId),revision:0},{$set:{emailState,updatedAt:new Date()}});
  await state.db.collection('crm-broker-activities').insertOne({broker:state.objectId(brokerId),office:mapping.office,team:mapping.team,type:'email-'+emailState,createdAt:new Date(),updatedAt:new Date()});
  return brokerId;
}

export async function revokeInvitation(state: State, brokerId: string, expectedRevision: number) {
  const session=state.client.startSession();
  try{return await session.withTransaction(async()=>{
    const filter={...state.filter,_id:state.objectId(brokerId),revision:expectedRevision,status:{$in:['invited','in-progress','correction-required']}};
    const broker=await state.db.collection('crm-brokers').findOneAndUpdate(filter,{$inc:{revision:1},$set:{updatedAt:new Date()}},{session,returnDocument:'after'});
    if(!broker)throw Error('Application changed or access denied');
    await state.db.collection('crm-broker-private').updateOne({broker:broker._id},{$unset:{tokenHash:'',otpHash:'',sessionHash:'',sessionExpiresAt:'',tokenExpiresAt:''}},{session});
    await state.db.collection('crm-broker-activities').insertOne({broker:broker._id,actor:state.objectId(String(state.actor.id)),actorRole:state.actor.role||'super-admin',office:broker.office,team:broker.team,type:'invitation-revoked',createdAt:new Date(),updatedAt:new Date()},{session});
  });}finally{await session.endSession()}
}

export async function resendInvitation(state: State, brokerId:string, revision:number, origin:string, deliver:BrokerDelivery=deliverBrokerMessage){
 const fresh=invitation(),session=state.client.startSession();let email='';
 try{await session.withTransaction(async()=>{
 const existing=await state.db.collection('crm-brokers').findOne({...state.filter,_id:state.objectId(brokerId),revision,status:{$in:['invited','in-progress']}},{session});
 if(!existing)throw Error('Only incomplete registrations can receive a new invitation');
 const p=await state.db.collection('crm-broker-private').findOne({broker:existing._id},{session});
 if(!p)throw Error('Registration recovery unavailable');
 if(p?.lastInvitationAt && new Date(p.lastInvitationAt).getTime()>Date.now()-60000)throw Error('Wait one minute before resending');
 const b=await state.db.collection('crm-brokers').findOneAndUpdate({...state.filter,_id:existing._id,revision,status:{$in:['invited','in-progress']}},{$inc:{revision:1},$set:{invitationExpiresAt:fresh.expiresAt,emailState:'queued',updatedAt:new Date()}},{session,returnDocument:'after'});
 if(!b)throw Error('Application changed or access denied');email=String(b.email);
 await state.db.collection('crm-broker-private').updateOne({_id:p._id,broker:b._id},{$set:{tokenHash:fresh.tokenHash,tokenExpiresAt:fresh.expiresAt,failedAttempts:0,otpSendCount:0,lastInvitationAt:new Date()},$unset:{otpHash:'',sessionHash:'',sessionExpiresAt:'',otpExpiresAt:'',lastOtpAt:''}},{session});
 await state.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,actor:state.objectId(String(state.actor.id)),actorRole:state.actor.role||'super-admin',type:'invitation-resent',createdAt:new Date(),updatedAt:new Date()},{session});
 });}finally{await session.endSession()}
 const emailState=await deliver({to:email,kind:'invitation',value:brokerRegistrationLink(origin,fresh.token)});
 await state.db.collection('crm-brokers').updateOne({_id:state.objectId(brokerId),revision:revision+1},{$set:{emailState}});
 await state.db.collection('crm-broker-activities').insertOne({broker:state.objectId(brokerId),actor:state.objectId(String(state.actor.id)),actorRole:state.actor.role||'super-admin',type:'email-'+emailState,createdAt:new Date(),updatedAt:new Date()});return {emailState};
}
