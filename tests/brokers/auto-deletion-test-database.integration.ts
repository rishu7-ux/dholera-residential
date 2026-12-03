/** Synthetic exact-ID TEST only. Target identity is checked before writes. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
import {runBrokerAutoDeletion} from '../../lib/brokers/auto-deletion';
import {brokerRetentionPolicySchema} from '../../lib/brokers/retention';

const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);
const target=new URL(uri);
assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');
assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
assert.equal(process.env.VERCEL,undefined);
const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000});
const oid=()=>new mongoose.mongo.ObjectId(),run=randomBytes(8).toString('hex');
const ids=Array.from({length:8},oid),leadId=oid(),old=new Date(Date.now()-49*3600000);
const policy=brokerRetentionPolicySchema.parse({version:'SYNTHETIC TEST ONLY',approvedBy:'TEST',approvedAt:'2026-12-01T00:00:00.000Z',rules:{'expired-invitation':2,draft:2,rejected:null,terminated:2,replaced:null,unsafe:null},backupDispositionReference:'TEST',legalHoldProcedureReference:'TEST'});
let connected=false,cleaned=false;
try{
 await client.connect();connected=true;
 const db=client.db(target.pathname.slice(1));
 const offices=await Promise.all(['noida','ahmedabad'].map(code=>db.collection('crm-offices').findOne({code,active:true},{projection:{_id:1}})));
 assert.ok(offices.every(Boolean));
 const state={client,db,objectId:(id?:string)=>new mongoose.mongo.ObjectId(id)};
 for(let index=0;index<8;index++){
  const office=offices[Math.floor(index/4)]!._id;
  const status=['invited','in-progress','registered','invited'][index%4];
  await db.collection('crm-brokers').insertOne({_id:ids[index],office,team:oid(),assignedSalesperson:oid(),name:'SYNTHETIC RETENTION TEST',agencyName:'SYNTHETIC',email:`retention-${run}-${index}@example.invalid`,phone:`78${randomBytes(4).readUInt32BE().toString().padStart(8,'0').slice(0,8)}`,status,revision:0,legalHold:false,...(status==='invited'?{invitationExpiresAt:old}:status==='in-progress'?{}:{brokerId:`SYNTHETIC-${run}-${index}`,relationshipTerminatedAt:old}),createdAt:old,updatedAt:old});
  await db.collection('crm-broker-private').insertOne({_id:oid(),broker:ids[index],createdAt:old,updatedAt:old});
  await db.collection('crm-broker-activities').insertOne({_id:oid(),broker:ids[index],office,type:'invitation-created',createdAt:old,updatedAt:old});
 }
 // One retained document and one linked lead must survive and block their broker deletion.
 await db.collection('crm-broker-documents').insertOne({_id:oid(),broker:ids[3],kind:'pan',legalHold:false,createdAt:old,updatedAt:old});
 await db.collection('central-leads').insertOne({_id:leadId,broker:ids[7],name:'SYNTHETIC RETENTION TEST',office:offices[1]!._id,createdAt:old,updatedAt:old});
 const result=await runBrokerAutoDeletion(state,policy,new Date(),8);
 assert.deepEqual(result,{examined:8,deleted:6,skipped:2,completeScan:true});
 for(const index of [0,1,2,4,5,6]){
  assert.equal(await db.collection('crm-brokers').countDocuments({_id:ids[index]}),0);
  assert.equal(await db.collection('crm-broker-private').countDocuments({broker:ids[index]}),0);
  assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:ids[index]}),2);
 }
 for(const index of [3,7])assert.equal(await db.collection('crm-brokers').countDocuments({_id:ids[index]}),1);
 assert.equal(await db.collection('central-leads').countDocuments({_id:leadId}),1);
 console.log('PASS synthetic TEST both offices: six eligible records deleted, document/lead blockers retained, audit retained');
}finally{
 try{if(connected){const db=client.db(target.pathname.slice(1));await db.collection('central-leads').deleteOne({_id:leadId});for(const name of ['crm-broker-private','crm-broker-activities','crm-broker-documents'])await db.collection(name).deleteMany({broker:{$in:ids}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});cleaned=true;}}
 finally{await client.close();console.log('TEST exact-ID cleanup '+(cleaned?'PASS':'INCOMPLETE'));}
}
