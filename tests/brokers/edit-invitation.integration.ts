import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {editAndResendInvitation,InvitationEditError} from '../../lib/brokers/edit-invitation';
import {createInvitation} from '../../lib/brokers/invitations';
import {requestOtp,verifyOtp,registrationSession,saveDraft} from '../../lib/brokers/registration';
import {deleteBrokerImmediately,BrokerDeletionBlocked} from '../../lib/brokers/deletion';
import {digest} from '../../lib/brokers/policy';
import type {brokerContext,brokerDatabase} from '../../lib/brokers/runtime';
import type {BrokerMessage,BrokerDelivery} from '../../lib/brokers/mail';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);
const target=new URL(uri);assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000}),ids:mongoose.mongo.ObjectId[]=[];
const officeIds:mongoose.mongo.ObjectId[]=[];
let checks=0;const pass=(name:string)=>{checks++;console.log('PASS '+name)};
try{
 await client.connect();const db=client.db(target.pathname.slice(1)),objectId=(id?:string)=>new mongoose.mongo.ObjectId(id);
 const external={db,client,objectId} as Awaited<ReturnType<typeof brokerDatabase>>;
 for(const officeName of ['noida','ahmedabad']){
  const office=objectId(),team=objectId(),person=objectId(),otherPerson=objectId();
  const state={db,client,objectId,actor:{id:String(person),role:'salesperson',office:String(office),team:String(team)},filter:{office,team,assignedSalesperson:person}} as unknown as NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
  const messages:BrokerMessage[]=[],mail:BrokerDelivery=async m=>{messages.push(m);return 'sent'};
  const suffix=randomBytes(6).toString('hex');officeIds.push(office);await db.collection('crm-offices').insertOne({_id:office,name:'SYNTHETIC EDIT '+suffix,code:'synthetic-edit-'+suffix,active:true});const phone=Number.parseInt(suffix.slice(0,8),16).toString().padStart(9,'0').slice(-9);
  const input={name:'SYNTHETIC EDIT',agencyName:'SYNTHETIC ONLY',email:`edit-${suffix}@example.invalid`,phone:'8'+phone};
  const id=await createInvitation(state,input,{office,team,assignedSalesperson:person},'https://synthetic.example.invalid',mail),broker=objectId(id);ids.push(broker);
  const original=new URL(messages.at(-1)!.value!).hash.slice(1);
  assert.equal(await requestOtp(external,original,mail),'sent');const oldOtp=messages.at(-1)!.value!;
  const oldSession=await verifyOtp(external,original,oldOtp);assert.ok(oldSession);
  await db.collection('crm-broker-private').updateOne({broker},{$set:{draft:{...input,address:'SYNTHETIC address',consent:true},consentVersion:'SYNTHETIC',consentRecordedAt:new Date()}});
  const documentId=objectId();await db.collection('crm-broker-documents').insertOne({_id:documentId,broker,kind:'SYNTHETIC',synthetic:true});
  const next={name:'SYNTHETIC CORRECTED',email:`corrected-${suffix}@example.invalid`,phone:'7'+phone};
  const result=await editAndResendInvitation(state,id,1,next,'https://synthetic.example.invalid',mail);assert.equal(result.emailState,'sent');assert.equal(messages.at(-1)!.to,next.email);
  const saved=await db.collection('crm-brokers').findOne({_id:broker});assert.equal(saved?.status,'invited');assert.equal(String(saved?.assignedSalesperson),String(person));assert.equal(String(saved?.office),String(office));assert.equal(String(saved?.team),String(team));assert.equal(String(saved?.invitedBy),String(person));assert.equal(await db.collection('crm-brokers').countDocuments({_id:broker}),1);
  assert.equal(saved?.name,next.name);assert.equal(saved?.phone,next.phone);assert.equal(saved?.email,next.email);pass(officeName+' name/email/phone edit, same application, assignment and scope preserved');
  assert.equal(await registrationSession(external,oldSession),null);assert.equal(await verifyOtp(external,original,oldOtp),null);assert.equal(await requestOtp(external,original,mail),'invalid');
  const p=await db.collection('crm-broker-private').findOne({broker});assert.equal(p?.draft.address,'SYNTHETIC address');assert.equal(p?.draft.email,next.email);assert.equal(p?.draft.consent,false);assert.equal(p?.consentRecordedAt,undefined);assert.equal(p?.otpHash,undefined);assert.equal(await db.collection('crm-broker-documents').countDocuments({_id:documentId,broker}),1);pass(officeName+' credential invalidation and preserved draft/documents');
  const audit=await db.collection('crm-broker-activities').findOne({broker,type:'invitation-corrected-and-resent'});assert.deepEqual(audit?.details.changedFields,['name','email','phone']);assert.equal(String(audit?.actor),String(person));assert.equal(JSON.stringify(audit).includes(next.email),false);pass(officeName+' actor audit without corrected PII');
  const currentToken=new URL(messages.at(-1)!.value!).hash.slice(1);assert.equal(await requestOtp(external,currentToken,mail),'sent');const currentOtp=messages.at(-1)!.value!;
  await assert.rejects(editAndResendInvitation(state,id,2,next,'https://synthetic.example.invalid',mail),(e:unknown)=>e instanceof InvitationEditError&&e.status===429);pass(officeName+' resend rate limit');
  await db.collection('crm-broker-private').updateOne({broker},{$set:{lastInvitationAt:new Date(0)}});
  const stranger={...state,actor:{...state.actor,id:String(otherPerson)}} as typeof state;
  await assert.rejects(editAndResendInvitation(stranger,id,2,next,'https://synthetic.example.invalid',mail));
  const foreign={...state,actor:{...state.actor,role:'team-leader'},filter:{office:objectId(),team:objectId()}} as typeof state;
  await assert.rejects(editAndResendInvitation(foreign,id,2,next,'https://synthetic.example.invalid',mail));
  const wrongTeam={...state,actor:{...state.actor,role:'team-leader'},filter:{office,team:objectId()}} as typeof state;
  await assert.rejects(editAndResendInvitation(wrongTeam,id,2,next,'https://synthetic.example.invalid',mail));pass(officeName+' other salesperson, cross-office and cross-team denial');
  const leader={...state,actor:{...state.actor,role:'team-leader'},filter:{office,team}} as typeof state;
  const failed=await editAndResendInvitation(leader,id,2,next,'https://synthetic.example.invalid',async()=>{throw Error('SENSITIVE PROVIDER FAILURE')});assert.equal(failed.emailState,'failed');assert.equal(failed.saved,true);assert.equal(failed.message.includes('SENSITIVE'),false);
  assert.equal(await verifyOtp(external,currentToken,currentOtp),null);pass(officeName+' authorized Team Leader and safe delivery failure');
  await db.collection('crm-broker-private').updateOne({broker},{$set:{lastInvitationAt:new Date(0)}});
  const admin={...state,actor:{...state.actor,role:'super-admin'},filter:{}} as typeof state;
  const race=await Promise.allSettled([editAndResendInvitation(admin,id,3,next,'https://synthetic.example.invalid',mail),editAndResendInvitation(admin,id,3,next,'https://synthetic.example.invalid',mail)]);assert.equal(race.filter(x=>x.status==='fulfilled').length,1);pass(officeName+' Super Admin safe retry and concurrent single winner');
  await db.collection('crm-broker-private').updateOne({broker},{$set:{lastInvitationAt:new Date(0)}});
  const duplicateId=objectId();ids.push(duplicateId);await db.collection('crm-brokers').insertOne({_id:duplicateId,name:'SYNTHETIC DUPLICATE',email:`dup-${suffix}@example.invalid`,phone:'6'+phone,office:objectId(),team:objectId(),status:'invited'});
  const before=await db.collection('crm-broker-private').findOne({broker});
  for(const change of [{email:`dup-${suffix}@example.invalid`},{phone:'6'+phone}])await assert.rejects(editAndResendInvitation(admin,id,4,{...next,...change},'https://synthetic.example.invalid',mail),(e:unknown)=>e instanceof InvitationEditError&&e.message.includes('Another broker'));
  assert.equal((await db.collection('crm-broker-private').findOne({broker}))?.tokenHash,before?.tokenHash);assert.equal((await db.collection('crm-brokers').findOne({_id:broker}))?.revision,4);pass(officeName+' duplicate email/phone rejected without partial update');
  const latestToken=new URL(messages.at(-1)!.value!).hash.slice(1);assert.equal(await requestOtp(external,latestToken,mail),'sent');const resumed=await verifyOtp(external,latestToken,messages.at(-1)!.value!);assert.ok(resumed);
  await db.collection('crm-broker-documents').deleteOne({_id:documentId,broker});
  await saveDraft(external,resumed,{...next,agencyName:input.agencyName,address:'SYNTHETIC address',consent:true},true);
  const registered=await db.collection('crm-brokers').findOne({_id:broker});assert.equal(registered?.status,'registered');assert.ok(registered?.brokerId);assert.equal(String(registered?.invitedBy),String(person));assert.equal(String(registered?.assignedSalesperson),String(person));pass(officeName+' corrected invitation registers with automatic Broker ID and preserved owner');
  await assert.rejects(editAndResendInvitation(admin,id,6,next,'https://synthetic.example.invalid',mail));assert.equal((await db.collection('crm-brokers').findOne({_id:broker}))?.brokerId,registered?.brokerId);pass(officeName+' Registered blocked, Broker ID preserved');
  const disposable=objectId();ids.push(disposable);await db.collection('crm-brokers').insertOne({_id:disposable,name:'SYNTHETIC DISPOSABLE',email:`delete-${suffix}@example.invalid`,phone:'5'+phone,status:'in-progress',office,team,assignedSalesperson:person,revision:0,legalHold:true});
  await assert.rejects(deleteBrokerImmediately(admin,String(disposable),0),BrokerDeletionBlocked);
  await db.collection('crm-brokers').updateOne({_id:disposable},{$set:{legalHold:false}});
  await assert.rejects(deleteBrokerImmediately(state,String(disposable),0),BrokerDeletionBlocked);assert.deepEqual(await deleteBrokerImmediately(admin,String(disposable),0),{ok:true});assert.equal(await db.collection('crm-brokers').countDocuments({_id:disposable}),0);pass(officeName+' deletion regression: legal hold and salesperson denied, eligible synthetic deleted');
  assert.ok(digest(original));
 }
 console.log(`${checks} targeted isolated database cases PASS`);
}finally{
 if(ids.length){const db=client.db(target.pathname.slice(1));for(const collection of ['crm-broker-activities','crm-broker-private','crm-broker-documents'])await db.collection(collection).deleteMany({broker:{$in:ids}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});assert.equal(await db.collection('crm-brokers').countDocuments({_id:{$in:ids}}),0);console.log('PASS exact-ID synthetic cleanup');}
 if(officeIds.length){const db=client.db(target.pathname.slice(1));await db.collection('crm-broker-counters').deleteMany({_id:{$in:officeIds}});await db.collection('crm-offices').deleteMany({_id:{$in:officeIds}});assert.equal(await db.collection('crm-offices').countDocuments({_id:{$in:officeIds}}),0);}
 await client.close();
}
