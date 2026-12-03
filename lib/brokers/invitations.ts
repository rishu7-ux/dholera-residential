import type { brokerContext } from './runtime';
import { deliverBrokerMessage, brokerRegistrationLink, type BrokerDelivery } from './mail';
import { invitation } from './policy';
type State = NonNullable<Awaited<ReturnType<typeof brokerContext>>>;

/** Atomic duplicate checks require these unique indexes before enabling invitation writes. */
export async function invitationIndexesReady(state: State) {
  const indexes = await state.db.collection('crm-brokers').indexes();
  return ['email','phone'].every(field => indexes.some(i => i.unique === true && Object.keys(i.key).length === 1 && i.key[field] === 1));
}
export async function createInvitation(state: State, input: {name:string;agencyName:string;email:string;phone:string}, mapping: {office: ReturnType<State['objectId']>;team:ReturnType<State['objectId']>;assignedSalesperson:ReturnType<State['objectId']>}, origin: string, deliver: BrokerDelivery = deliverBrokerMessage) {
  if(!await invitationIndexesReady(state)) throw Error('Broker duplicate-protection indexes unavailable');
  const token=invitation(), now=new Date();
  const session=state.client.startSession(); let brokerId='';
  try {await session.withTransaction(async()=>{
    const result=await state.db.collection('crm-brokers').insertOne({...input,...mapping,status:'invited',emailState:'queued',invitationExpiresAt:token.expiresAt,revision:0,createdAt:now,updatedAt:now},{session});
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
 const b=await state.db.collection('crm-brokers').findOneAndUpdate({...state.filter,_id:state.objectId(brokerId),revision,status:{$in:['invited','in-progress','registered','submitted','correction-required','approved','rejected']}},{$inc:{revision:1},$set:{invitationExpiresAt:fresh.expiresAt,emailState:'queued',updatedAt:new Date()}},{session,returnDocument:'after'});
 if(!b)throw Error('Application changed or access denied');email=String(b.email);
 const p=await state.db.collection('crm-broker-private').findOne({broker:b._id},{session});
 if(p?.lastInvitationAt && new Date(p.lastInvitationAt).getTime()>Date.now()-60000)throw Error('Wait one minute before resending');
 await state.db.collection('crm-broker-private').updateOne({broker:b._id},{$set:{tokenHash:fresh.tokenHash,tokenExpiresAt:fresh.expiresAt,failedAttempts:0,lastInvitationAt:new Date()},$unset:{otpHash:'',sessionHash:'',sessionExpiresAt:'',otpExpiresAt:''}},{session});
 await state.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,actor:state.objectId(String(state.actor.id)),actorRole:state.actor.role||'super-admin',type:'invitation-resent',createdAt:new Date(),updatedAt:new Date()},{session});
 });}finally{await session.endSession()}
 const emailState=await deliver({to:email,kind:'invitation',value:brokerRegistrationLink(origin,fresh.token)});
 await state.db.collection('crm-brokers').updateOne({_id:state.objectId(brokerId),revision:revision+1},{$set:{emailState}});return {emailState};
}
