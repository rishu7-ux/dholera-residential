/** Exact-ID synthetic TEST transaction check. Never run against Production. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
import {BrokerDeletionBlocked,deleteBrokerImmediately,createInstantBrokerDeletion,type RegisteredBrokerDeletionPolicy} from '../../lib/brokers/deletion';
import type {brokerContext} from '../../lib/brokers/runtime';

const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);
const target=new URL(uri);
assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');
assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000});
const oid=()=>new mongoose.mongo.ObjectId(),ids:mongoose.mongo.ObjectId[]=[],leadIds:mongoose.mongo.ObjectId[]=[];
const run=randomBytes(8).toString('hex');

let connected=false,cleaned=false;
try{
 await client.connect();connected=true;
 const db=client.db(target.pathname.slice(1));
 const offices=await Promise.all(['noida','ahmedabad'].map(code=>db.collection('crm-offices').findOne({code,active:true},{projection:{_id:1}})));
 assert.ok(offices.every(Boolean));
 const policy:RegisteredBrokerDeletionPolicy={version:'SYNTHETIC-ONLY',approvedBy:'SYNTHETIC TEST FIXTURE',approvedAt:new Date(Date.now()-1000).toISOString(),officeIds:offices.map(o=>String(o!._id)),purpose:'junk-fake-test',confirmationIsClassification:true};
 const simpleDelete=createInstantBrokerDeletion(()=>policy);
 const wrongOfficeDelete=createInstantBrokerDeletion(()=>({...policy,officeIds:[String(oid())]}));
 const futurePolicyDelete=createInstantBrokerDeletion(()=>({...policy,approvedAt:new Date(Date.now()+3600000).toISOString()}));
 const actorId=oid(),state={client,db,objectId:(id:string)=>new mongoose.mongo.ObjectId(id),actor:{id:String(actorId),role:'super-admin',active:true}} as unknown as NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
 for(const role of ['team-leader','salesperson'])for(const operation of [deleteBrokerImmediately,simpleDelete])await assert.rejects(operation({...state,actor:{...state.actor,role}} as typeof state,String(oid()),0),BrokerDeletionBlocked);
 await assert.rejects(deleteBrokerImmediately({...state,actor:{...state.actor,active:false}} as typeof state,String(oid()),0),BrokerDeletionBlocked);
 for(const [officeIndex,office] of offices.entries()){
  const fixtures:Array<Record<string,unknown>&{status:string;legalHold?:boolean;document?:boolean;lead?:boolean;privateHold?:boolean;activityHold?:boolean}>=[
   {status:'invited',legalHold:false,invitationExpiresAt:new Date(Date.now()+72*3600000)},
   {status:'in-progress',legalHold:false},
   {status:'invited',legalHold:false,document:true},
   {status:'invited',legalHold:false,lead:true},
   {status:'invited',legalHold:true},
   {status:'registered',legalHold:false,brokerId:`SYNTHETIC-${run}-${officeIndex}`},
   {status:'invited',legalHold:false,mandatoryRetentionUntil:new Date(Date.now()+86400000)},
   {status:'invited',legalHold:false,privateHold:true},
   {status:'invited',legalHold:false,activityHold:true},
   {status:'registered',legalHold:false,brokerId:`SYNTHETIC-REGISTERED-${run}-${officeIndex}`,submittedAt:new Date()},
   {status:'submitted',legalHold:false,submittedAt:new Date()},
   {status:'registered',legalHold:false,brokerId:`SYNTHETIC-DOCUMENT-${run}-${officeIndex}`,submittedAt:new Date(),document:true},
   {status:'submitted',legalHold:false,submittedAt:new Date(),lead:true},
   {status:'registered',legalHold:false,brokerId:`SYNTHETIC-RETAINED-${run}-${officeIndex}`,submittedAt:new Date(),mandatoryRetentionUntil:new Date(Date.now()+86400000)},
   // Invitations created before retention support have no legalHold field.
   {status:'invited',invitationExpiresAt:new Date(Date.now()+72*3600000)},
   {status:'registered',brokerId:`SYNTHETIC-LEGACY-${run}-${officeIndex}`,submittedAt:new Date()},
   {status:'registered',legalHold:false,brokerId:`SYNTHETIC-CONCURRENT-${run}-${officeIndex}`,submittedAt:new Date()},
  ];
  for(const [index,fixture] of fixtures.entries()){
   const id=oid();ids.push(id);
   const {document,lead,privateHold,activityHold,...fields}=fixture;
   await db.collection('crm-brokers').insertOne({_id:id,office:office!._id,team:oid(),name:'SYNTHETIC INSTANT DELETE TEST',agencyName:'SYNTHETIC',email:`instant-delete-${run}-${officeIndex}-${index}@example.invalid`,phone:`79${randomBytes(4).readUInt32BE().toString().padStart(8,'0').slice(0,8)}`,revision:0,createdAt:new Date(),updatedAt:new Date(),...fields});
   await db.collection('crm-broker-private').insertOne({_id:oid(),broker:id,tokenHash:'synthetic-'+run,...(privateHold?{legalHold:true}:{}),createdAt:new Date()});
   await db.collection('crm-broker-activities').insertOne({_id:oid(),broker:id,type:'invitation-created',...(activityHold?{legalHold:true}:{}),createdAt:new Date()});
   if(document)await db.collection('crm-broker-documents').insertOne({_id:oid(),broker:id,kind:'pan',current:true,createdAt:new Date()});
   if(lead){const leadId=oid();leadIds.push(leadId);await db.collection('central-leads').insertOne({_id:leadId,idempotencyKey:`synthetic-instant-delete-${run}-${officeIndex}-${index}`,broker:id,name:'SYNTHETIC INSTANT DELETE TEST',office:office!._id,createdAt:new Date()});}
  }
  const start=officeIndex*fixtures.length;
  for(const index of [0,1]){
   const id=ids[start+index];assert.deepEqual(await deleteBrokerImmediately(state,String(id),0),{ok:true});
   assert.equal(await db.collection('crm-brokers').countDocuments({_id:id}),0);
   assert.equal(await db.collection('crm-broker-private').countDocuments({broker:id}),0);
   assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id}),2);
   assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id,type:'broker-deleted',actor:actorId,actorRole:'super-admin'}),1);
   await assert.rejects(deleteBrokerImmediately(state,String(id),0),BrokerDeletionBlocked);
  }
  for(const index of [2,3,4,5,6,7,8]){
   const id=ids[start+index];await assert.rejects(deleteBrokerImmediately(state,String(id),0),BrokerDeletionBlocked);
   assert.equal(await db.collection('crm-brokers').countDocuments({_id:id}),1);
  }
  for(const index of [9,10]){
   const id=ids[start+index];
   await assert.rejects(deleteBrokerImmediately(state,String(id),0),BrokerDeletionBlocked);
   await assert.rejects(wrongOfficeDelete(state,String(id),0),BrokerDeletionBlocked);
   await assert.rejects(futurePolicyDelete(state,String(id),0),BrokerDeletionBlocked);
   assert.deepEqual(await simpleDelete(state,String(id),0),{ok:true});
   assert.equal(await db.collection('crm-brokers').countDocuments({_id:id}),0);
   assert.equal(await db.collection('crm-broker-private').countDocuments({broker:id}),0);
   assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id}),3);
   assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id,type:'relationship-terminated',actor:actorId,actorRole:'super-admin','details.policyVersion':policy.version}),1);
   assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id,type:'broker-deleted',actor:actorId,actorRole:'super-admin','details.policyVersion':policy.version}),1);
   await assert.rejects(simpleDelete(state,String(id),0),BrokerDeletionBlocked);
  }
  for(const index of [11,12,13]){
   const id=ids[start+index];await assert.rejects(simpleDelete(state,String(id),0),BrokerDeletionBlocked);
   assert.equal(await db.collection('crm-brokers').countDocuments({_id:id}),1);
  }
  for(const index of [14,15]){
   const id=ids[start+index];
   assert.deepEqual(await (index===15?simpleDelete:deleteBrokerImmediately)(state,String(id),0),{ok:true});
   assert.equal(await db.collection('crm-brokers').countDocuments({_id:id}),0);
   assert.equal(await db.collection('crm-broker-private').countDocuments({broker:id}),0);
   assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id,type:'broker-deleted'}),1);
  }
  const concurrentId=ids[start+16];
  const concurrent=await Promise.allSettled([simpleDelete(state,String(concurrentId),0),simpleDelete(state,String(concurrentId),0)]);
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(concurrent.filter(r=>r.status==='rejected').length,1);
  assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:concurrentId,type:'broker-deleted'}),1);
 }
 console.log('PASS TEST Noida and Ahmedabad: immediate invited/draft/registered/submitted deletion, approved confirmation-only policy, default/wrong-office/future-policy denial, automatic audit, protected documents/leads/holds/retention, role denial and retry safety');
}finally{
 try{if(connected){const db=client.db(target.pathname.slice(1));if(leadIds.length)await db.collection('central-leads').deleteMany({_id:{$in:leadIds}});for(const name of ['crm-broker-private','crm-broker-activities','crm-broker-documents'])await db.collection(name).deleteMany({broker:{$in:ids}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});cleaned=true;}}
 finally{await client.close();console.log('TEST exact-ID fixture cleanup '+(cleaned?'PASS':'INCOMPLETE'));}
}
