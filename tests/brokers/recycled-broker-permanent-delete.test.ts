import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import mongoose from 'mongoose';
import {permanentlyDeleteRecycledBroker,restoreBroker} from '../../lib/brokers/recycle-bin';
import {approvedRegisteredBrokerDeletionPolicy} from '../../lib/brokers/deletion';
test('recycled broker deletion preserves policy, linked leads, documents, audit and transactional rollback',async()=>{
 const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());assert.equal(uri.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(uri.pathname,'/omana-phase5-crm-stage-20261017a');uri.searchParams.set('authSource','admin');uri.searchParams.set('tls','true');uri.searchParams.set('w','majority');
 const client=new mongoose.mongo.MongoClient(uri.toString());await client.connect();const db=client.db(),oid=(id?:string)=>new mongoose.mongo.ObjectId(id),actor=oid(),ids:mongoose.Types.ObjectId[]=[],leadIds:mongoose.Types.ObjectId[]=[];
 const state={db,client,objectId:oid,actor:{id:String(actor),role:'super-admin',active:true},filter:{}};
 const input={revision:1,confirmation:'DELETE',reason:'SYNTHETIC disposable record verification',disposable:true};
 try{
  for(const scope of ['gladiator','titans','royal','individual']){
   const id=oid();ids.push(id);const office=scope==='individual'?null:oid(),now=new Date();
   const broker={_id:id,name:'SYNTHETIC protected fixture',email:String(id)+'@example.invalid',phone:'8'+String(BigInt('0x'+String(id).slice(-10))).slice(-9).padStart(9,'0'),office,team:oid(),status:'invited',revision:1,deletedAt:now};
   await db.collection('crm-brokers').insertOne(broker);await db.collection('crm-broker-private').insertOne({broker:id,draft:{name:'SYNTHETIC preserved draft'}});
   for(const role of ['salesperson','team-leader'])await assert.rejects(permanentlyDeleteRecycledBroker({...state,actor:{...state.actor,role}} as never,String(id),input),/Super Admin/);
   await assert.rejects(permanentlyDeleteRecycledBroker({...state,actor:{...state.actor,active:false}} as never,String(id),input),/Super Admin/);
   for(const patch of [{confirmation:'delete'},{disposable:false},{revision:0},{reason:'short'}])await assert.rejects(permanentlyDeleteRecycledBroker(state as never,String(id),{...input,...patch}));
   await db.collection('crm-brokers').updateOne({_id:id},{$unset:{deletedAt:''}});await assert.rejects(permanentlyDeleteRecycledBroker(state as never,String(id),input),/no longer recycled/);await db.collection('crm-brokers').updateOne({_id:id},{$set:{deletedAt:now}});
   const lead=oid();leadIds.push(lead);await db.collection('central-leads').insertOne({_id:lead,idempotencyKey:String(lead),broker:id,name:'SYNTHETIC linked lead'});
   await assert.rejects(permanentlyDeleteRecycledBroker(state as never,String(id),input),/linked customer leads/);assert.ok(await db.collection('central-leads').findOne({_id:lead}));
   await db.collection('central-leads').updateOne({_id:lead},{$unset:{broker:''}});
   const document=await db.collection('crm-broker-documents').insertOne({broker:id,kind:'synthetic'});await assert.rejects(permanentlyDeleteRecycledBroker(state as never,String(id),input),/retained documents/);await db.collection('crm-broker-documents').deleteOne({_id:document.insertedId});
   for(const protection of [{legalHold:true},{retentionProtected:true},{retentionUntil:new Date(Date.now()+60000)},{mandatoryRetentionUntil:'invalid'}]){
    await db.collection('crm-broker-private').updateOne({broker:id},{$set:protection});await assert.rejects(permanentlyDeleteRecycledBroker(state as never,String(id),input));await db.collection('crm-broker-private').updateOne({broker:id},{$unset:{legalHold:'',retentionProtected:'',retentionUntil:'',mandatoryRetentionUntil:''}});
   }
   await db.collection('crm-brokers').updateOne({_id:id},{$set:{status:'registered',brokerId:'SYNTHETIC-'+String(id)}});await assert.rejects(permanentlyDeleteRecycledBroker(state as never,String(id),input),/Company approval/);
   const originalCode='SYNTHETIC-'+String(id);await db.collection('crm-brokers').updateOne({_id:id},{$set:{office:oid(approvedRegisteredBrokerDeletionPolicy()!.officeIds[0])}});
   const faulty=new Proxy(db,{get(target,key){if(key==='collection')return (name:string)=>name==='crm-brokers'?new Proxy(target.collection(name),{get(collection,k){if(k==='deleteOne')return async()=>{throw Error('SYNTHETIC final delete failure')};const value=Reflect.get(collection,k);return typeof value==='function'?value.bind(collection):value;}}):target.collection(name);const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
   await assert.rejects(permanentlyDeleteRecycledBroker({...state,db:faulty} as never,String(id),input),/final delete failure/);assert.ok(await db.collection('crm-broker-private').findOne({broker:id}));assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:id,type:'broker-permanently-deleted'}),0);
   await permanentlyDeleteRecycledBroker(state as never,String(id),input);assert.equal(await db.collection('crm-brokers').countDocuments({_id:id}),0);assert.equal(await db.collection('crm-broker-private').countDocuments({broker:id}),0);assert.ok(await db.collection('central-leads').findOne({_id:lead}));
   assert.equal((await db.collection('crm-broker-activities').findOne({broker:id,type:'broker-permanently-deleted'}))?.details.brokerId,originalCode);await assert.rejects(permanentlyDeleteRecycledBroker(state as never,String(id),input));await assert.rejects(restoreBroker(state as never,String(id),1));
  }
 }finally{await db.collection('crm-broker-private').deleteMany({broker:{$in:ids}});await db.collection('crm-broker-documents').deleteMany({broker:{$in:ids}});await db.collection('crm-broker-activities').deleteMany({broker:{$in:ids}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});await db.collection('central-leads').deleteMany({_id:{$in:leadIds}});await client.close();}
});
