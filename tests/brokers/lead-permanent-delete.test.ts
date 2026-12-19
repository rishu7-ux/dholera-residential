import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import mongoose from 'mongoose';
import {permanentlyDeleteRecycledLead,changeLeadRecycleState,type RecycleState} from '../../lib/crm/recycle-bin';
test('manual recycled lead deletion is authorized, transactional, specific and preserves linked data',async()=>{
 const raw=execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const uri=new URL(raw);assert.equal(uri.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(uri.pathname,'/omana-phase5-crm-stage-20261017a');uri.searchParams.set('authSource','admin');uri.searchParams.set('tls','true');uri.searchParams.set('w','majority');
 const client=new mongoose.mongo.MongoClient(uri.toString());await client.connect();const db=client.db();const oid=(id?:string)=>new mongoose.mongo.ObjectId(id);const lead=oid(),other=oid(),broker=oid(),actor=oid();
 const state={db,client,objectId:oid,actor:{id:String(actor),role:'super-admin',active:true}} as unknown as RecycleState;
 const now=new Date();const input={confirmation:'DELETE',reason:'SYNTHETIC deliberate test deletion',deletedAt:now.toISOString(),updatedAt:now.toISOString()};
 try{
  await db.collection('crm-brokers').insertOne({_id:broker,name:'SYNTHETIC preserved broker'});
  await db.collection('central-leads').insertMany([{_id:lead,name:'SYNTHETIC removal',idempotencyKey:String(lead),broker,updatedAt:now},{_id:other,name:'SYNTHETIC unchanged',idempotencyKey:String(other),updatedAt:now}]);
  await assert.rejects(permanentlyDeleteRecycledLead(state,String(lead),input),/no longer recycled/);
  await db.collection('central-leads').updateOne({_id:lead},{$set:{deletedAt:now}});
  for(const user of [{role:'salesperson',active:true},{role:'team-leader',active:true},{role:'super-admin',active:false}])await assert.rejects(permanentlyDeleteRecycledLead({...state,actor:{id:String(actor),...user}} as never,String(lead),input),/Super Admin/);
  for(const patch of [{confirmation:'delete'},{reason:'short'},{deletedAt:'invalid'},{updatedAt:new Date(0).toISOString()}])await assert.rejects(permanentlyDeleteRecycledLead(state,String(lead),{...input,...patch}));
  for(const protection of [{legalHold:true},{retentionProtected:true},{retentionUntil:new Date(Date.now()+60000)},{retentionUntil:'invalid'}]){
   await db.collection('central-leads').updateOne({_id:lead},{$set:protection});await assert.rejects(permanentlyDeleteRecycledLead(state,String(lead),input),/protected/);await db.collection('central-leads').updateOne({_id:lead},{$unset:{legalHold:'',retentionProtected:'',retentionUntil:''}});
  }
  await db.collection('crm-activities').insertOne({lead,event:'SYNTHETIC original history'});
  await db.collection('crm-assignment-notifications').insertOne({lead,status:'queued'});
  const faultDb=new Proxy(db,{get(target,key){if(key==='collection')return (name:string)=>name==='crm-activities'?{insertOne:async()=>{throw Error('synthetic audit failure')}}:target.collection(name);const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
  await assert.rejects(permanentlyDeleteRecycledLead({...state,db:faultDb} as never,String(lead),input),/audit failure/);
  assert.ok(await db.collection('central-leads').findOne({_id:lead}));assert.equal((await db.collection('crm-assignment-notifications').findOne({lead}))?.status,'queued');
  await permanentlyDeleteRecycledLead(state,String(lead),input);
  assert.equal(await db.collection('central-leads').countDocuments({_id:lead}),0);assert.ok(await db.collection('central-leads').findOne({_id:other}));assert.ok(await db.collection('crm-brokers').findOne({_id:broker}));assert.equal(await db.collection('crm-activities').countDocuments({lead}),2);assert.equal((await db.collection('crm-assignment-notifications').findOne({lead}))?.status,'blocked');
  await assert.rejects(permanentlyDeleteRecycledLead(state,String(lead),input));
  await changeLeadRecycleState(state,String(other),'delete','SYNTHETIC recycle regression');await changeLeadRecycleState(state,String(other),'restore');assert.ok(await db.collection('central-leads').findOne({_id:other,deletedAt:{$exists:false}}));
 }finally{await db.collection('central-leads').deleteMany({_id:{$in:[lead,other]}});await db.collection('crm-brokers').deleteOne({_id:broker});await db.collection('crm-activities').deleteMany({lead:{$in:[lead,other]}});await db.collection('crm-assignment-notifications').deleteMany({lead});await client.close();}
});
