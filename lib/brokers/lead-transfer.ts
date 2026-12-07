import {isSuperAdmin} from '../crm/access';
import type {brokerContext} from './runtime';
type State=NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
export class BrokerLeadTransferBlocked extends Error{}
const valid=(id:string)=>/^[a-f\d]{24}$/i.test(id);
const currentLinks=(id:ReturnType<State['objectId']>,stringId:string)=>({broker:{$in:[id,stringId]}});
export async function brokerLeadTransferOptions(state:State,sourceId:string){
 if(!isSuperAdmin(state.actor)||state.actor.active===false)throw new BrokerLeadTransferBlocked('Super Admin access required.');
 if(!valid(sourceId))throw new BrokerLeadTransferBlocked('Invalid broker.');
 const source=await state.db.collection('crm-brokers').findOne({_id:state.objectId(sourceId)});
 if(!source)throw new BrokerLeadTransferBlocked('Broker not found.');
 const links=currentLinks(source._id,sourceId);
 const [count,leads,targets]=await Promise.all([
  state.db.collection('central-leads').countDocuments(links),
  state.db.collection('central-leads').find(links,{projection:{name:1,phone:1,assignedSalesperson:1,office:1,team:1,broker:1}}).sort({_id:1}).limit(100).toArray(),
  state.db.collection('crm-brokers').find({_id:{$ne:source._id},status:'registered',office:source.office??null,team:source.team??null},{projection:{name:1,brokerId:1,agencyName:1,assignedSalesperson:1}}).sort({name:1}).limit(100).toArray(),
 ]);
 const owners=targets.length?await state.db.collection('users').find({_id:{$in:targets.map(t=>t.assignedSalesperson)},role:'salesperson',active:true,eligibleForAssignment:true,office:source.office??null,team:source.team??null},{projection:{_id:1}}).toArray():[];
 const eligibleOwners=new Set(owners.map(owner=>String(owner._id)));
 return {count,leads,targets:targets.filter(t=>eligibleOwners.has(String(t.assignedSalesperson))).map(t=>({_id:t._id,name:t.name,brokerId:t.brokerId,agencyName:t.agencyName}))};
}
export async function transferBrokerLeads(state:State,sourceId:string,targetId:string,revision:number){
 if(!isSuperAdmin(state.actor)||state.actor.active===false)throw new BrokerLeadTransferBlocked('Super Admin access required.');
 if(!valid(sourceId)||!valid(targetId)||sourceId===targetId||!Number.isInteger(revision)||revision<0)throw new BrokerLeadTransferBlocked('Invalid transfer. Refresh and try again.');
 const sourceOid=state.objectId(sourceId),targetOid=state.objectId(targetId),session=state.client.startSession();
 try{return await session.withTransaction(async()=>{
  const source=await state.db.collection('crm-brokers').findOne({_id:sourceOid,revision},{session});
  if(!source)throw new BrokerLeadTransferBlocked('Source broker changed. Refresh and try again.');
  if(source.legalHold===true||source.retentionProtected===true)throw new BrokerLeadTransferBlocked('Source broker is subject to a hold or protected retention.');
  const target=await state.db.collection('crm-brokers').findOne({_id:targetOid,status:'registered',office:source.office??null,team:source.team??null},{session});
  if(!target)throw new BrokerLeadTransferBlocked('Select a registered broker in the same office and team.');
  if(target.legalHold===true||target.retentionProtected===true)throw new BrokerLeadTransferBlocked('Target broker is subject to a hold or protected retention.');
  const owner=await state.db.collection('users').findOne({_id:target.assignedSalesperson,role:'salesperson',active:true,eligibleForAssignment:true,office:target.office??null,team:target.team??null},{session});
  if(!owner)throw new BrokerLeadTransferBlocked('Target broker has no active eligible salesperson.');
  const links=currentLinks(sourceOid,sourceId),leads=await state.db.collection('central-leads').find(links,{session}).toArray();
  if(!leads.length)throw new BrokerLeadTransferBlocked('No linked customer leads remain. Refresh and try again.');
  for(const lead of leads){if(String(lead.office??'')!==String(source.office??'')||String(lead.team??'')!==String(source.team??''))throw new BrokerLeadTransferBlocked('A linked lead has a different office or team. Review before transfer.');if(lead.legalHold===true||lead.retentionProtected===true)throw new BrokerLeadTransferBlocked('A linked lead is subject to a hold or protected retention.');}
  const now=new Date(),actor=state.objectId(String(state.actor.id));
  const locked=await state.db.collection('crm-brokers').updateOne({_id:sourceOid,revision},{$inc:{revision:1},$set:{updatedAt:now}},{session});
  if(locked.modifiedCount!==1)throw new BrokerLeadTransferBlocked('Source broker changed. Refresh and try again.');
  const targetLock=await state.db.collection('crm-brokers').updateOne({_id:targetOid,revision:target.revision,status:'registered'},{$inc:{revision:1},$set:{updatedAt:now}},{session});
  if(targetLock.modifiedCount!==1)throw new BrokerLeadTransferBlocked('Target broker changed. Refresh and try again.');
  for(const lead of leads){
   const changed=await state.db.collection('central-leads').updateOne({_id:lead._id,broker:lead.broker},{$set:{broker:targetOid,updatedAt:now}},{session});
   if(changed.modifiedCount!==1)throw new BrokerLeadTransferBlocked('A lead changed during transfer. Retry safely.');
   await state.db.collection('crm-activities').insertOne({lead:lead._id,office:lead.office??null,team:lead.team??null,assignedSalesperson:lead.assignedSalesperson,actor,event:'broker-transferred',details:{from:sourceId,to:targetId},createdAt:now,updatedAt:now},{session});
  }
  await state.db.collection('crm-broker-activities').insertMany([
   {broker:sourceOid,office:source.office??null,team:source.team??null,actor,actorRole:'super-admin',type:'leads-transferred-out',details:{to:targetId,count:leads.length},createdAt:now,updatedAt:now},
   {broker:targetOid,office:target.office??null,team:target.team??null,actor,actorRole:'super-admin',type:'leads-transferred-in',details:{from:sourceId,count:leads.length},createdAt:now,updatedAt:now},
  ],{session});
  return {transferred:leads.length,remaining:0};
 });}finally{await session.endSession()}
}
