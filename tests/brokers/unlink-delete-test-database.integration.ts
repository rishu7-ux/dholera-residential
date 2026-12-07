import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { prepareNoidaLocalStagingEnvironment } from '../../lib/noida-staging-runtime';
import { BrokerDeletionBlocked, deleteBrokerImmediately } from '../../lib/brokers/deletion';

const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
uri.searchParams.set('authSource','admin');uri.searchParams.set('tls','true');uri.searchParams.set('w','majority');
assert.equal(uri.hostname,'cluster0.zshxfui.mongodb.net');
assert.equal(uri.pathname,'/omana-phase5-crm-stage-20261017a');
prepareNoidaLocalStagingEnvironment({NOIDA_LOCAL_STAGING_MODE:'1',MONGODB_URI:uri.toString(),PAYLOAD_SECRET:randomBytes(48).toString('hex'),NOIDA_SMTP_DELIVERY_ENABLED:'0'});
const client=new mongoose.mongo.MongoClient(uri.toString()),oid=()=>new mongoose.mongo.ObjectId(),run=randomUUID(),created:{brokers:mongoose.mongo.ObjectId[];leads:mongoose.mongo.ObjectId[];actors:mongoose.mongo.ObjectId[]}={brokers:[],leads:[],actors:[]};
let db:mongoose.mongo.Db|undefined;
try{
 await client.connect();db=client.db();assert.equal(db.databaseName,'omana-phase5-crm-stage-20261017a');
 for(const [label,officeId] of [['Noida','6b013381e8ea01522b1d5752'],['Ahmedabad','6b0133b5e8ea01522b1d575b']]){
  const office=oidFrom(officeId),team:{_id:mongoose.mongo.ObjectId;salespeople:mongoose.mongo.ObjectId[]}|null=await db.collection('crm-teams').findOne({office,active:true}) as { _id:mongoose.mongo.ObjectId;salespeople:mongoose.mongo.ObjectId[]}|null;assert.ok(team,`${label} TEST team`);
  const seller:{_id:mongoose.mongo.ObjectId}|null=await db.collection('users').findOne({_id:{$in:team.salespeople},role:'salesperson',office,team:team._id,active:true,eligibleForAssignment:true}) as {_id:mongoose.mongo.ObjectId}|null;assert.ok(seller);
  const broker=oid(),actor=oid(),leads=[oid(),oid(),oid()],now=new Date();created.brokers.push(broker);created.actors.push(actor);created.leads.push(...leads);
  await db.collection('users').insertOne({_id:actor,name:'SYNTHETIC UNLINK ADMIN',email:`synthetic-unlink-admin-${run}-${label}@example.invalid`,role:'super-admin',active:true,createdAt:now,updatedAt:now});
  await db.collection('crm-brokers').insertOne({_id:broker,name:`SYNTHETIC ${label} DELETE ${run}`,agencyName:'TEST',email:`synthetic-unlink-${label}-${run}@example.invalid`,phone:label==='Noida'?'9888012301':'9888012302',status:'registered',brokerId:`SYNTHETIC-UNLINK-${label}-${run}`,office,team:team._id,assignedSalesperson:seller._id,invitedBy:seller._id,revision:0,legalHold:false,submittedAt:now,createdAt:now,updatedAt:now});
  await db.collection('central-leads').insertMany(leads.map((id,i)=>({_id:id,idempotencyKey:`synthetic-unlink-${run}-${label}-${i}`,name:`SYNTHETIC ${label} CUSTOMER ${i}`,phone:`9898${label==='Noida'?'1':'2'}0000${i}`,source:'Broker',priority:'warm',status:'new',broker,brokerInvitedBy:seller._id,office,team:team._id,assignedSalesperson:seller._id,createdAt:now,updatedAt:now})));
  const state={db,client,objectId:oidFrom,actor:{id:String(actor),role:'super-admin',active:true}} as Parameters<typeof deleteBrokerImmediately>[0];
  await assert.rejects(deleteBrokerImmediately({...state,actor:{id:String(seller._id),role:'salesperson',active:true}} as typeof state,String(broker),0),BrokerDeletionBlocked);
  assert.equal(await db.collection('central-leads').countDocuments({broker}),3);
  const result=await deleteBrokerImmediately(state,String(broker),0);assert.deepEqual(result,{ok:true});
  assert.equal(await db.collection('crm-brokers').countDocuments({_id:broker}),0);
  for(const id of leads){const savedLead:mongoose.mongo.WithId<mongoose.mongo.Document>|null=await db.collection('central-leads').findOne({_id:id});assert.ok(savedLead);assert.equal(savedLead.broker,undefined);assert.equal(String(savedLead.brokerInvitedBy),String(seller._id));assert.equal(String(savedLead.assignedSalesperson),String(seller._id));assert.equal(String(savedLead.office),String(office));assert.equal(String(savedLead.team),String(team._id));assert.equal(savedLead.brokerLastLinkedId,String(broker));assert.equal(await db.collection('crm-activities').countDocuments({lead:id,event:'lead-updated','details.formerBrokerId':String(broker)}),1)}
  assert.equal(await db.collection('crm-broker-activities').countDocuments({broker,type:'leads-unlinked'}),1);
  assert.equal(await db.collection('crm-broker-activities').countDocuments({broker,type:'broker-deleted','details.unlinkedLeads':3}),1);
  console.log(`${label}: PASS linked leads retained, unlinked, attribution and assignments preserved, audit recorded, salesperson denied`);
  if(label==='Noida'){
   const guardedBroker=oid(),guardedLead=oid();created.brokers.push(guardedBroker);created.leads.push(guardedLead);
   await db.collection('crm-brokers').insertOne({_id:guardedBroker,name:`SYNTHETIC GUARDED ${run}`,agencyName:'TEST',email:`synthetic-guarded-${run}@example.invalid`,phone:'9888012310',status:'registered',brokerId:`SYNTHETIC-GUARDED-${run}`,office,team:team._id,assignedSalesperson:seller._id,invitedBy:seller._id,revision:0,legalHold:false,submittedAt:now,createdAt:now,updatedAt:now});
   await db.collection('central-leads').insertOne({_id:guardedLead,idempotencyKey:`synthetic-guarded-${run}`,name:'SYNTHETIC GUARDED CUSTOMER',source:'Broker',broker:guardedBroker,brokerInvitedBy:seller._id,office,team:team._id,assignedSalesperson:seller._id,legalHold:true,createdAt:now,updatedAt:now});
   await assert.rejects(deleteBrokerImmediately(state,String(guardedBroker),0),BrokerDeletionBlocked);
   assert.equal(await db.collection('crm-brokers').countDocuments({_id:guardedBroker,revision:0}),1);
   assert.equal(await db.collection('central-leads').countDocuments({_id:guardedLead,broker:guardedBroker}),1);
   await db.collection('central-leads').updateOne({_id:guardedLead},{$set:{legalHold:false,retentionUntil:new Date(Date.now()+86400000)}});
   await assert.rejects(deleteBrokerImmediately(state,String(guardedBroker),0),BrokerDeletionBlocked);
   await db.collection('central-leads').updateOne({_id:guardedLead},{$unset:{retentionUntil:''}});
   const faultDb=new Proxy(db,{get(target,key,receiver){if(key!=='collection')return Reflect.get(target,key,receiver);return (name:string)=>{const collection=target.collection(name);if(name!=='crm-activities')return collection;return new Proxy(collection,{get(inner,method){if(method==='insertOne')return async()=>{throw new Error('Synthetic transaction failure')};const value=Reflect.get(inner,method,inner);return typeof value==='function'?value.bind(inner):value}})}}});
   await assert.rejects(deleteBrokerImmediately({...state,db:faultDb},String(guardedBroker),0),/Synthetic transaction failure/);
   assert.equal(await db.collection('crm-brokers').countDocuments({_id:guardedBroker,revision:0}),1);
   assert.equal(await db.collection('central-leads').countDocuments({_id:guardedLead,broker:guardedBroker}),1);
   assert.equal(await db.collection('crm-activities').countDocuments({lead:guardedLead,event:'lead-updated'}),0);
   console.log('Noida: PASS legal hold and retention denial; mid-transaction failure rolled back broker lock and lead unlink');
  }
 }
}finally{if(db){for(const col of ['crm-activities','central-leads'])await db.collection(col).deleteMany(col==='crm-activities'?{lead:{$in:created.leads}}:{_id:{$in:created.leads}});await db.collection('crm-broker-activities').deleteMany({broker:{$in:created.brokers}});await db.collection('crm-brokers').deleteMany({_id:{$in:created.brokers}});await db.collection('users').deleteMany({_id:{$in:created.actors}});for(const [col,ids] of [['central-leads',created.leads],['crm-brokers',created.brokers],['users',created.actors]] as const)assert.equal(await db.collection(col).countDocuments({_id:{$in:ids}}),0)}await client.close();console.log('PASS exact-ID synthetic cleanup')}

function oidFrom(value?:string){return new mongoose.mongo.ObjectId(value)}
