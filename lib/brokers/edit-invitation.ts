import { inviteSchema, invitation } from './policy';
import { invitationIndexesReady } from './invitations';
import { brokerRegistrationLink, deliverBrokerMessage, type BrokerDelivery } from './mail';
import type { brokerContext } from './runtime';
type State = NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
export const editInvitationSchema = inviteSchema.pick({name:true,email:true,phone:true}).strict();
export class InvitationEditError extends Error {
  constructor(public readonly status:number, message:string) { super(message); }
}

/** Reuses the application and rotates every external credential in the same transaction. */
export async function editAndResendInvitation(state:State,id:string,revision:number,input:unknown,origin:string,deliver:BrokerDelivery=deliverBrokerMessage) {
  const actor=state.actor;
  if(actor.active===false||!['super-admin','team-leader','salesperson'].includes(actor.role||'super-admin'))throw new InvitationEditError(403,'You cannot edit this invitation.');
  const parsed=editInvitationSchema.safeParse(input);
  if(!parsed.success)throw new InvitationEditError(400,'Enter a broker name, a valid email address and a valid 10-digit mobile number.');
  if(!/^[a-f\d]{24}$/i.test(id)||!Number.isSafeInteger(revision)||revision<0)throw new InvitationEditError(400,'Refresh the broker record before editing.');
  if(!await invitationIndexesReady(state))throw new InvitationEditError(503,'Duplicate protection is unavailable. Try again later.');
  const fresh=invitation(),session=state.client.startSession();
  let scope:{office:unknown;team:unknown}|undefined;
  try {
    await session.withTransaction(async()=>{
      const filter={...state.filter,_id:state.objectId(id),...(actor.role==='salesperson'?{assignedSalesperson:state.objectId(String(actor.id))}:{})};
      const b=await state.db.collection('crm-brokers').findOne(filter,{session});
      if(!b)throw new InvitationEditError(404,'Broker not found or access denied.');
      if(!['invited','in-progress'].includes(String(b.status)))throw new InvitationEditError(409,'Only Invited or In Progress brokers can use Edit & Resend Invitation.');
      if(b.revision!==revision)throw new InvitationEditError(409,'This application changed. Refresh before retrying.');
      const p=await state.db.collection('crm-broker-private').findOne({broker:b._id},{session});
      if(!p)throw new InvitationEditError(409,'Registration recovery is unavailable.');
      if(p.lastInvitationAt&&new Date(p.lastInvitationAt).getTime()>Date.now()-60000)throw new InvitationEditError(429,'Wait one minute before editing or resending again.');
      const duplicate=await state.db.collection('crm-brokers').findOne({_id:{$ne:b._id},$or:[{email:parsed.data.email},{phone:parsed.data.phone}]},{session,projection:{_id:1}});
      if(duplicate)throw new InvitationEditError(409,'Another broker already uses this email address or mobile number.');
      const changedFields=(['name','email','phone'] as const).filter(field=>b[field]!==parsed.data[field]);
      const now=new Date();
      const result=await state.db.collection('crm-brokers').updateOne({...filter,revision,status:{$in:['invited','in-progress']}},{$set:{...parsed.data,status:'invited',emailState:'queued',invitationExpiresAt:fresh.expiresAt,updatedAt:now},$inc:{revision:1}},{session});
      if(result.modifiedCount!==1)throw new InvitationEditError(409,'This application changed. Refresh before retrying.');
      await state.db.collection('crm-broker-private').updateOne({_id:p._id,broker:b._id},{$set:{tokenHash:fresh.tokenHash,tokenExpiresAt:fresh.expiresAt,lastInvitationAt:now,failedAttempts:0,otpSendCount:0,updatedAt:now,...(p.draft?{'draft.name':parsed.data.name,'draft.email':parsed.data.email,'draft.phone':parsed.data.phone,'draft.consent':false}:{})},$unset:{otpHash:'',otpExpiresAt:'',lastOtpAt:'',sessionHash:'',sessionExpiresAt:'',consentVersion:'',consentRecordedAt:''}},{session});
      scope={office:b.office,team:b.team};
      // Field names only: do not retain corrected PII or credentials in audit details.
      await state.db.collection('crm-broker-activities').insertOne({broker:b._id,...scope,actor:state.objectId(String(actor.id)),actorRole:actor.role||'super-admin',type:'invitation-corrected-and-resent',details:{changedFields},createdAt:now,updatedAt:now},{session});
    });
  } catch(error) {
    if((error as {code?:number}).code===11000)throw new InvitationEditError(409,'Another broker already uses this email address or mobile number.');
    throw error;
  } finally { await session.endSession(); }
  let emailState:Awaited<ReturnType<BrokerDelivery>>='failed';
  try{emailState=await deliver({to:parsed.data.email,kind:'invitation',value:brokerRegistrationLink(origin,fresh.token)});}catch{/* Provider details and secrets must not reach logs or responses. */}
  const deliverySession=state.client.startSession();
  try{await deliverySession.withTransaction(async()=>{
    const updated=await state.db.collection('crm-brokers').updateOne({_id:state.objectId(id),revision:revision+1},{$set:{emailState,updatedAt:new Date()}},{session:deliverySession});
    if(updated.matchedCount===1)await state.db.collection('crm-broker-activities').insertOne({broker:state.objectId(id),...scope,actor:state.objectId(String(actor.id)),actorRole:actor.role||'super-admin',type:'email-'+emailState,createdAt:new Date(),updatedAt:new Date()},{session:deliverySession});
  });}finally{await deliverySession.endSession();}
  return {ok:emailState!=='failed',saved:true,emailState,revision:revision+1,message:emailState==='failed'?'Details saved, but invitation delivery failed. Check the email address and retry after one minute.':emailState==='sent'?'Details saved and a fresh invitation sent. Previous links, codes and sessions are invalid.':'Details saved. Email delivery is queued; the invitation has not been confirmed sent.'};
}
