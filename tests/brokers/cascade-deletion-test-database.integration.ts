/** Synthetic TEST only. No Production connection, emails or real documents. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
import {createInstantBrokerDeletion,BrokerDeletionBlocked,type RegisteredBrokerDeletionPolicy,type BrokerDocumentDeletionPolicy} from '../../lib/brokers/deletion';
import {encryptDocument,encryptedDocumentBytes} from '../../lib/brokers/document-security';
import type {brokerContext} from '../../lib/brokers/runtime';
const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);const target=new URL(uri);
assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000}),oid=()=>new mongoose.mongo.ObjectId();
const ids:mongoose.mongo.ObjectId[]=[],leadIds:mongoose.mongo.ObjectId[]=[],run=randomBytes(8).toString('hex');let connected=false;
try{
 await client.connect();connected=true;const db=client.db(target.pathname.slice(1));
 const offices=await Promise.all(['noida','ahmedabad'].map(code=>db.collection('crm-offices').findOne({code,active:true},{projection:{_id:1}})));assert.ok(offices.every(Boolean));
 const policy:RegisteredBrokerDeletionPolicy={version:'SYNTHETIC-REGISTRATION',approvedBy:'SYNTHETIC FIXTURE',approvedAt:new Date(Date.now()-1000).toISOString(),officeIds:offices.map(o=>String(o!._id)),purpose:'junk-fake-test',confirmationIsClassification:true};
 const docPolicy:BrokerDocumentDeletionPolicy={version:'SYNTHETIC-CASCADE',approvedBy:'SYNTHETIC FIXTURE',approvedAt:policy.approvedAt,officeIds:policy.officeIds,registrationPolicyVersion:policy.version,deleteAtlasCiphertext:true,backupDisposition:'existing-approved-backup-retention'};
 const remove=createInstantBrokerDeletion(()=>policy,()=>docPolicy),withoutApproval=createInstantBrokerDeletion(()=>policy,()=>null);
 const actor=oid(),state={client,db,objectId:(id:string)=>new mongoose.mongo.ObjectId(id),actor:{id:String(actor),role:'super-admin',active:true}} as unknown as NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
 async function fixture(office:mongoose.mongo.ObjectId){
  const id=oid(),team=oid();ids.push(id);
  await db.collection('crm-brokers').insertOne({_id:id,office,team,status:'registered',brokerId:`SYNTHETIC-${run}-${ids.length}`,legalHold:false,revision:0,name:'SYNTHETIC CASCADE',email:`cascade-${run}-${ids.length}@example.invalid`,phone:`77${run.slice(0,4)}${String(ids.length).padStart(4,'0')}`,createdAt:new Date(),submittedAt:new Date()});
  await db.collection('crm-broker-private').insertOne({broker:id,tokenHash:'synthetic',otpHash:'synthetic',sessionHash:'synthetic',draft:{name:'SYNTHETIC'}});
  const docs=['aadhaar','pan','gst','cancelled-cheque','rera','pan'].map((kind,index)=>{const did=oid();return {_id:did,broker:id,office,team,kind,storageKey:String(did),...encryptDocument(Buffer.from('SYNTHETIC TEST DOCUMENT ONLY'),randomBytes(32),Buffer.from(String(did))),current:index<4,...(index===4?{removedAt:new Date()}:{}),legalHold:false,createdAt:new Date()};});
  await db.collection('crm-broker-documents').insertMany(docs);
  await db.collection('crm-broker-activities').insertOne({broker:id,office,team,type:'document-uploaded',createdAt:new Date()});return {id,docs};
 }
 async function intact(id:mongoose.mongo.ObjectId){assert.equal(await db.collection('crm-brokers').countDocuments({_id:id}),1);assert.equal(await db.collection('crm-broker-private').countDocuments({broker:{$in:[id,String(id)]}}),1);assert.equal(await db.collection('crm-broker-documents').countDocuments({broker:id}),6);assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:{$in:[id,String(id)]}}),1);}
 for(const office of offices){
  const {id}=await fixture(office!._id);
  await assert.rejects(withoutApproval(state,String(id),0),BrokerDeletionBlocked);await intact(id);
  for(const role of ['team-leader','salesperson'])await assert.rejects(remove({...state,actor:{...state.actor,role}} as typeof state,String(id),0),BrokerDeletionBlocked);
  for(const bad of [{...docPolicy,registrationPolicyVersion:'wrong'},{...docPolicy,officeIds:[String(oid())]},{...docPolicy,approvedAt:new Date(Date.now()+3600000).toISOString()}]){await assert.rejects(createInstantBrokerDeletion(()=>policy,()=>bad)(state,String(id),0),BrokerDeletionBlocked);await intact(id);}
  assert.deepEqual(await remove(state,String(id),0),{ok:true});
  assert.equal(await db.collection('crm-brokers').countDocuments({_id:id}),0);assert.equal(await db.collection('crm-broker-documents').countDocuments({broker:id}),0);assert.equal(await db.collection('crm-broker-private').countDocuments({broker:id}),0);
  assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id,type:'document-uploaded'}),1);
  assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id,type:'broker-deleted',actor,'details.deletedDocuments':6,'details.documentDeletionPolicyVersion':docPolicy.version}),1);
  await assert.rejects(remove(state,String(id),0),BrokerDeletionBlocked);
  for(const change of [{legalHold:true},{retentionProtected:true},{mandatoryRetentionUntil:new Date(Date.now()+86400000)},{retentionUntil:'invalid'},{storageKey:'https://external.invalid/object'},{office:oid()}]){
   const f=await fixture(office!._id);await db.collection('crm-broker-documents').updateOne({_id:f.docs[0]._id},{$set:change});await assert.rejects(remove(state,String(f.id),0),BrokerDeletionBlocked);await intact(f.id);
  }
  for(const scope of ['broker','private','audit','lead','private-string','audit-string']){
   const f=await fixture(office!._id);
   if(scope==='broker')await db.collection('crm-brokers').updateOne({_id:f.id},{$set:{legalHold:true}});
   if(scope==='private')await db.collection('crm-broker-private').updateOne({broker:f.id},{$set:{retentionUntil:new Date(Date.now()+3600000)}});
   if(scope==='audit')await db.collection('crm-broker-activities').updateOne({broker:f.id},{$set:{legalHold:true}});
   if(scope==='private-string')await db.collection('crm-broker-private').updateOne({broker:f.id},{$set:{broker:String(f.id),legalHold:true}});
   if(scope==='audit-string')await db.collection('crm-broker-activities').updateOne({broker:f.id},{$set:{broker:String(f.id),legalHold:true}});
   if(scope==='lead'){const lid=oid();leadIds.push(lid);await db.collection('central-leads').insertOne({_id:lid,broker:f.id,idempotencyKey:`cascade-${run}-${lid}`,name:'SYNTHETIC',office:office!._id});}
   await assert.rejects(remove(state,String(f.id),0),BrokerDeletionBlocked);await intact(f.id);
  }
  const rollback=await fixture(office!._id);let injected=false;
  const failingDb=new Proxy(db,{get(t,key){if(key==='collection')return (name:string)=>{const c=t.collection(name);if(name!=='crm-broker-activities')return c;return new Proxy(c,{get(ct,ck){if(ck==='insertOne')return async()=>{injected=true;throw Error('SYNTHETIC audit failure after profile/documents/private removal')};const v=Reflect.get(ct,ck);return typeof v==='function'?v.bind(ct):v;}})};const v=Reflect.get(t,key);return typeof v==='function'?v.bind(t):v;}});
  await assert.rejects(remove({...state,db:failingDb} as typeof state,String(rollback.id),0),/SYNTHETIC audit failure/);assert.equal(injected,true);await intact(rollback.id);
  for(const original of rollback.docs){const restored=await db.collection('crm-broker-documents').findOne({_id:original._id});assert.ok(restored);assert.deepEqual(encryptedDocumentBytes(restored.encrypted),original.encrypted);assert.deepEqual(encryptedDocumentBytes(restored.nonce),original.nonce);assert.deepEqual(encryptedDocumentBytes(restored.tag),original.tag);}
  assert.equal((await db.collection('crm-broker-private').findOne({broker:rollback.id}))?.otpHash,'synthetic');
  const concurrent=await fixture(office!._id);const outcomes=await Promise.allSettled([remove(state,String(concurrent.id),0),remove(state,String(concurrent.id),0)]);assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);assert.equal(await db.collection('crm-broker-documents').countDocuments({broker:concurrent.id}),0);assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:concurrent.id,type:'broker-deleted'}),1);
 }
 console.log('PASS Noida + Ahmedabad: six encrypted documents (current/replaced/removed), profile and token/session cascade; approval/role/scope denial; document/broker/private/audit holds, retention and linked leads; preserved audit; retry/concurrency; late-failure transaction rollback.');
}finally{
 try{if(connected){const db=client.db(target.pathname.slice(1));if(leadIds.length)await db.collection('central-leads').deleteMany({_id:{$in:leadIds}});for(const c of ['crm-broker-documents','crm-broker-private','crm-broker-activities'])await db.collection(c).deleteMany({broker:{$in:[...ids,...ids.map(String)]}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});console.log('PASS exact-ID synthetic cleanup');}}finally{await client.close();}
}
