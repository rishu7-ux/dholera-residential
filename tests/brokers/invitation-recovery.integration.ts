import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { createInvitation, resendInvitation } from '../../lib/brokers/invitations';
import { requestOtp, verifyOtp } from '../../lib/brokers/registration';
import type { brokerContext, brokerDatabase } from '../../lib/brokers/runtime';
import type { BrokerMessage, BrokerDelivery } from '../../lib/brokers/mail';
import { resolveNoidaStagingMongoUri } from '../../lib/noida-staging-runtime';

const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);
const target=new URL(uri);assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000});
const ids:mongoose.mongo.ObjectId[]=[];
try{
 await client.connect();const db=client.db(target.pathname.slice(1));
 const objectId=(id?:string)=>new mongoose.mongo.ObjectId(id);
 const external={db,client,objectId} as Awaited<ReturnType<typeof brokerDatabase>>;
 for(const officeCode of ['noida','ahmedabad']){
  const office=objectId(),team=objectId(),person=objectId(),actor=objectId();
  const state={db,client,objectId,actor:{id:String(actor),role:'salesperson',office:String(office),team:String(team)},filter:{office,team,assignedSalesperson:person}} as unknown as NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
  const messages:BrokerMessage[]=[];const mail:BrokerDelivery=async message=>{messages.push(message);return 'sent'};
  const suffix=randomBytes(5).toString('hex'),input={name:'SYNTHETIC RECOVERY',agencyName:'SYNTHETIC ONLY',email:`recovery-${officeCode}-${suffix}@example.invalid`,phone:'8'+String(parseInt(suffix.slice(0,9),16)).padStart(9,'0').slice(0,9)};
  const id=await createInvitation(state,input,{office,team,assignedSalesperson:person},'https://synthetic.example.invalid',mail);const broker=objectId(id);ids.push(broker);
  const original=new URL(messages.at(-1)!.value!).hash.slice(1);
  await db.collection('crm-broker-private').updateOne({broker},{$set:{tokenExpiresAt:new Date(0)}});
  assert.equal(await requestOtp(external,original,mail),'expired');
  const recovered=await resendInvitation(state,id,0,'https://synthetic.example.invalid',mail);assert.equal(recovered.emailState,'sent');
  await db.collection('crm-broker-private').updateOne({broker},{$set:{draft:{name:'SYNTHETIC SAVED DRAFT',address:'TEST ONLY'}}});
  const foreign={...state,filter:{office:objectId(),team:objectId(),assignedSalesperson:objectId()}} as typeof state;
  await assert.rejects(resendInvitation(foreign,id,1,'https://synthetic.example.invalid',mail));
  const fresh=new URL(messages.at(-1)!.value!).hash.slice(1);assert.notEqual(fresh,original);assert.equal(await verifyOtp(external,original,'000000'),null);
  const delivery=await Promise.all([requestOtp(external,fresh,mail),requestOtp(external,fresh,mail)]);assert.equal(delivery.filter(v=>v==='sent').length,1);
  const code=messages.at(-1)!.value!;
  await db.collection('crm-broker-private').updateOne({broker},{$set:{otpExpiresAt:new Date(0),lastOtpAt:new Date(0)}});
  assert.equal(await verifyOtp(external,fresh,code),null);
  assert.equal(await requestOtp(external,fresh,mail),'sent');
  const replacementCode=messages.at(-1)!.value!;assert.notEqual(replacementCode,code);
  assert.equal(await verifyOtp(external,fresh,code),null);
  assert.ok(await verifyOtp(external,fresh,replacementCode));
  const saved=await db.collection('crm-brokers').findOne({_id:broker});assert.equal(saved?.status,'in-progress');assert.equal(String(saved?.assignedSalesperson),String(person));assert.equal(await db.collection('crm-brokers').countDocuments({email:input.email}),1);
  await db.collection('crm-broker-private').updateOne({broker},{$set:{lastInvitationAt:new Date(0)}});
  const failed=await resendInvitation(state,id,2,'https://synthetic.example.invalid',async()=> 'failed');assert.equal(failed.emailState,'failed');
  assert.deepEqual((await db.collection('crm-broker-private').findOne({broker}))?.draft,{name:'SYNTHETIC SAVED DRAFT',address:'TEST ONLY'});
  assert.equal((await db.collection('crm-brokers').findOne({_id:broker}))?.emailState,'failed');
  assert.equal(await db.collection('crm-brokers').countDocuments({email:input.email}),1);
  await db.collection('crm-broker-private').updateOne({broker},{$set:{lastInvitationAt:new Date(0)}});
  const simultaneous=await Promise.allSettled([resendInvitation(state,id,3,'https://synthetic.example.invalid',mail),resendInvitation(state,id,3,'https://synthetic.example.invalid',mail)]);
  assert.equal(simultaneous.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(await db.collection('crm-brokers').countDocuments({email:input.email}),1);
  await db.collection('crm-brokers').updateOne({_id:broker},{$set:{status:'registered',brokerId:'SYNTHETIC-'+officeCode.toUpperCase()+'-'+suffix}});
  await assert.rejects(resendInvitation(state,id,4,'https://synthetic.example.invalid',mail));
  console.log(officeCode+' recovery PASS: expired token, single concurrent OTP, preserved owner, no duplicate, registered blocked');
 }
}finally{
 if(ids.length){const db=client.db(target.pathname.slice(1));for(const name of ['crm-broker-activities','crm-broker-private'])await db.collection(name).deleteMany({broker:{$in:ids}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});assert.equal(await db.collection('crm-brokers').countDocuments({_id:{$in:ids}}),0);console.log('exact-ID TEST cleanup PASS')}
 await client.close();
}
