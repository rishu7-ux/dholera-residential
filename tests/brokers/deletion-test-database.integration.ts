/** Exact-ID synthetic TEST transaction check. Never run against Production. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
import {createBrokerDeletionOperation,BrokerDeletionBlocked} from '../../lib/brokers/deletion';
import {brokerRetentionPolicySchema} from '../../lib/brokers/retention';
import type {brokerContext} from '../../lib/brokers/runtime';

const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);
const target=new URL(uri);assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000});
const oid=()=>new mongoose.mongo.ObjectId(),ids=Array.from({length:6},oid),leadIds:mongoose.mongo.ObjectId[]=[],run=randomBytes(8).toString('hex');
const policy=brokerRetentionPolicySchema.parse({version:'SYNTHETIC ONLY',approvedBy:'TEST',approvedAt:'2026-01-01T00:00:00.000Z',rules:{'expired-invitation':30,draft:30,rejected:90,terminated:180,replaced:7,unsafe:0},backupDispositionReference:'TEST',legalHoldProcedureReference:'TEST'});
let connected=false,cleaned=false;
try{
 await client.connect();connected=true;const db=client.db(target.pathname.slice(1));const actorId=oid();
 const offices=await Promise.all(['noida','ahmedabad'].map(code=>db.collection('crm-offices').findOne({code,active:true},{projection:{_id:1,code:1}})));assert.ok(offices.every(Boolean));
 const state={client,db,objectId:(id:string)=>new mongoose.mongo.ObjectId(id),actor:{id:String(actorId),role:'super-admin',active:true}} as unknown as NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
 const remove=createBrokerDeletionOperation(()=>policy),old=new Date(Date.now()-400*86400000);
 for(const [index,id] of ids.entries()){
  await db.collection('crm-brokers').insertOne({_id:id,office:offices[Math.floor(index/3)]!._id,team:oid(),name:'SYNTHETIC DELETE TEST',agencyName:'SYNTHETIC',email:`delete-${run}-${index}@example.invalid`,phone:`78${randomBytes(4).readUInt32BE().toString().padStart(8,'0').slice(0,8)}`,status:'invited',revision:0,legalHold:false,invitationExpiresAt:old,createdAt:old,updatedAt:old});
  await db.collection('crm-broker-private').insertOne({_id:oid(),broker:id,tokenHash:'synthetic-'+run,createdAt:old,updatedAt:old});
  await db.collection('crm-broker-activities').insertOne({_id:oid(),broker:id,type:'invitation-created',createdAt:old,updatedAt:old});
 }
 for(const index of [0,3]){
  const protectedDocument=oid();await db.collection('crm-broker-documents').insertOne({_id:protectedDocument,broker:ids[index+1],kind:'pan',current:true,createdAt:old,updatedAt:old});
  await assert.rejects(remove(state,String(ids[index+1]),0),BrokerDeletionBlocked);
  assert.equal(await db.collection('crm-brokers').countDocuments({_id:ids[index+1]}),1);
  assert.equal(await db.collection('crm-broker-documents').countDocuments({_id:protectedDocument}),1);
  const leadId=oid();leadIds.push(leadId);await db.collection('central-leads').insertOne({_id:leadId,idempotencyKey:`synthetic-delete-${run}-${index}`,broker:ids[index+2],name:'SYNTHETIC DELETE TEST',office:offices[Math.floor(index/3)]!._id,createdAt:old,updatedAt:old});
  await assert.rejects(remove(state,String(ids[index+2]),0),BrokerDeletionBlocked);
  assert.equal(await db.collection('central-leads').countDocuments({_id:leadId,broker:ids[index+2]}),1);
  assert.deepEqual(await remove(state,String(ids[index]),0),{ok:true});
  for(const name of ['crm-brokers','crm-broker-private'])assert.equal(await db.collection(name).countDocuments(name==='crm-brokers'?{_id:ids[index]}:{broker:ids[index]}),0);
  assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:ids[index]}),2);
 }
 console.log('PASS TEST Noida and Ahmedabad: eligible expired invitations deleted; retained documents and linked leads blocked');
}finally{
 try{if(connected){const db=client.db(target.pathname.slice(1));if(leadIds.length)await db.collection('central-leads').deleteMany({_id:{$in:leadIds}});for(const name of ['crm-broker-private','crm-broker-activities','crm-broker-documents'])await db.collection(name).deleteMany({broker:{$in:ids}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});cleaned=true}}
 finally{await client.close();console.log('TEST exact-ID fixture cleanup '+(cleaned?'PASS':'INCOMPLETE'))}
}
