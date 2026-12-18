import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {recycleBroker,restoreBroker,BrokerRecycleError} from '../../lib/brokers/recycle-bin';
import {changeLeadRecycleState} from '../../lib/crm/recycle-bin';
import {registrationSession,requestOtp,verifyOtp} from '../../lib/brokers/registration';
import {digest} from '../../lib/brokers/policy';
import {editAndResendInvitation} from '../../lib/brokers/edit-invitation';
import {crmLeadRead} from '../../lib/crm/access';
import {dynamicBrokerScope} from '../../lib/brokers/scope';
export async function verifyRecycleScenario(mode:'profile'|'documents'|'links'|'rollback'|'edit'){
 const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
 assert.equal(uri.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(uri.pathname,'/omana-phase5-crm-stage-20261017a');uri.searchParams.set('tls','true');uri.searchParams.set('authSource','admin');uri.searchParams.set('w','majority');
 const client=new mongoose.mongo.MongoClient(uri.toString(),{serverSelectionTimeoutMS:15000}),oid=(id?:string)=>new mongoose.mongo.ObjectId(id),ids:mongoose.mongo.ObjectId[]=[],leadIds:mongoose.mongo.ObjectId[]=[];
 await client.connect();const db=client.db('omana-phase5-crm-stage-20261017a'),admin=oid(),marker=randomBytes(6).toString('hex');
 const state={db,client,objectId:oid,actor:{id:String(admin),role:'super-admin',active:true},filter:{}} as unknown as Parameters<typeof recycleBroker>[0];
 try{
  for(const [index,label] of ['Gladiator','Titans','Royal','individual'].entries())for(const status of ['invited','in-progress','registered']){
   const broker=oid(),lead=oid(),office=label==='individual'?null:oid(),team=label==='individual'?null:oid(),seller=oid();ids.push(broker);leadIds.push(lead);
   const token=randomBytes(32).toString('base64url'),sessionToken=randomBytes(32).toString('base64url');
   const original={_id:broker,name:'SYNTHETIC '+marker,agencyName:'SYNTHETIC',email:`recycle-${marker}-${index}-${status}@example.invalid`,phone:`7${randomBytes(5).readUIntBE(0,5).toString().slice(-9).padStart(9,'0')}`,status,office,team,assignedSalesperson:seller,invitedBy:seller,revision:0,registrationDetails:{address:'SYNTHETIC address'},...(status==='registered'?{brokerId:`SYNTHETIC-${marker}-${index}`}:{})};
   await db.collection('crm-brokers').insertOne(original);
   const priv={broker,draft:{name:'SYNTHETIC',consent:true},tokenHash:digest(token),tokenExpiresAt:new Date(Date.now()+3600000),otpHash:digest(digest(token)+':123456'),otpExpiresAt:new Date(Date.now()+300000),failedAttempts:0,sessionHash:digest(sessionToken),sessionExpiresAt:new Date(Date.now()+3600000)};
   await db.collection('crm-broker-private').insertOne(priv);
   await db.collection('crm-broker-documents').insertOne({broker,kind:'synthetic-test',encrypted:Buffer.from('SYNTHETIC CIPHERTEXT'),current:false});
   const originalLead={_id:lead,name:'SYNTHETIC lead',idempotencyKey:`recycle-${marker}-${index}-${status}`,source:'synthetic',status:'new',notes:'KEEP NOTES',broker,office,team,assignedSalesperson:seller};
   await db.collection('central-leads').insertOne(originalLead);
   await db.collection('crm-assignment-notifications').insertOne({lead,status:'queued',kind:'reminder'});
   for(const role of ['salesperson','team-leader']){
    await assert.rejects(recycleBroker({...state,actor:{id:String(seller),role,active:true}} as never,String(broker),0,'SYNTHETIC reason'),BrokerRecycleError);
    await assert.rejects(changeLeadRecycleState({...state,actor:{id:String(seller),role,active:true}} as never,String(lead),'delete','SYNTHETIC reason'));
    await assert.rejects(restoreBroker({...state,actor:{id:String(seller),role,active:true}} as never,String(broker),0),BrokerRecycleError);
   }
   const documentsBefore=await db.collection('crm-broker-documents').find({broker}).toArray();
   if(mode==='rollback'){
    const faultDb=new Proxy(db,{get(target,key){if(key==='collection')return (name:string)=>name==='crm-broker-activities'?{insertOne:async()=>{throw Error('SYNTHETIC audit fault')}}:target.collection(name);const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
    await assert.rejects(recycleBroker({...state,db:faultDb} as never,String(broker),0,'SYNTHETIC reason'),/audit fault/);
    assert.equal((await db.collection('crm-brokers').findOne({_id:broker}))?.deletedAt,undefined);
    assert.equal((await db.collection('crm-broker-private').findOne({broker}))?.tokenHash,priv.tokenHash);
   }
   await recycleBroker(state,String(broker),0,'SYNTHETIC reason');
   const deleted=await db.collection('crm-brokers').findOne({_id:broker});assert.ok(deleted?.deletedAt);assert.equal(deleted.brokerId,original.brokerId);assert.equal(String(deleted.assignedSalesperson),String(seller));
   assert.deepEqual(await db.collection('central-leads').findOne({_id:lead}),originalLead);
   assert.deepEqual(await db.collection('crm-broker-documents').find({broker}).toArray(),documentsBefore);
   assert.equal(await registrationSession({...state,objectId:oid},sessionToken),null);assert.equal(await requestOtp({...state,objectId:oid},token,async()=>{throw Error('must not send')}),'invalid');assert.equal(await verifyOtp({...state,objectId:oid},token,'123456'),null);
   await assert.rejects(db.collection('crm-brokers').insertOne({...original,_id:oid()}),e=>(e as {code?:number}).code===11000);
   if(mode==='rollback'){
    const faultDb=new Proxy(db,{get(target,key){if(key==='collection')return (name:string)=>name==='crm-activities'?{insertOne:async()=>{throw Error('SYNTHETIC lead audit fault')}}:target.collection(name);const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
    await assert.rejects(changeLeadRecycleState({...state,db:faultDb} as never,String(lead),'delete','SYNTHETIC reason'),/lead audit fault/);
    assert.deepEqual(await db.collection('central-leads').findOne({_id:lead}),originalLead);
   }
   await changeLeadRecycleState(state,String(lead),'delete','SYNTHETIC reason');assert.equal(await db.collection('central-leads').countDocuments({_id:lead,deletedAt:{$exists:false}}),0);
   assert.ok(await db.collection('crm-brokers').findOne({_id:broker}));
   assert.equal((await db.collection('crm-assignment-notifications').findOne({lead}))?.status,'blocked');
   if(mode==='edit')await assert.rejects(editAndResendInvitation({...state,filter:{deletedAt:{$exists:false}}},String(broker),1,{name:'SYNTHETIC',email:original.email,phone:original.phone},'https://synthetic.example.invalid',async()=>{throw Error('must not send')}));
   await restoreBroker(state,String(broker),1);assert.equal((await db.collection('crm-brokers').findOne({_id:broker}))?.deletedAt,undefined);
   assert.ok((await db.collection('central-leads').findOne({_id:lead}))?.deletedAt);
   await changeLeadRecycleState(state,String(lead),'restore');const restored=await db.collection('central-leads').findOne({_id:lead});for(const field of ['notes','status','source'])assert.equal(restored?.[field],originalLead[field as keyof typeof originalLead]);assert.equal(String(restored?.broker),String(broker));
   await assert.rejects(restoreBroker(state,String(broker),1));await assert.rejects(changeLeadRecycleState(state,String(lead),'restore'));
   assert.equal(await db.collection('crm-broker-activities').countDocuments({broker,type:'broker-recycled'}),1);assert.equal(await db.collection('crm-activities').countDocuments({lead,event:'lead-restored'}),1);
   const actor={id:String(seller),role:'salesperson',active:true,office:office?String(office):undefined,team:team?String(team):undefined,...(!office?{salespersonType:'individual'}:{})};const scope=dynamicBrokerScope(actor);assert.ok(scope);
   assert.deepEqual(await crmLeadRead({req:{user:{id:String(admin),role:'super-admin'}}} as never),{deletedAt:{exists:false}});
  }
  console.log(`PASS ${mode}: 12 synthetic lifecycle cases across all current office types and individual scope`);
 }finally{
  for(const name of ['crm-broker-private','crm-broker-documents','crm-broker-activities'])await db.collection(name).deleteMany({broker:{$in:ids}});
  await db.collection('crm-assignment-notifications').deleteMany({lead:{$in:leadIds}});
  await db.collection('crm-activities').deleteMany({lead:{$in:leadIds}});await db.collection('central-leads').deleteMany({_id:{$in:leadIds}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});await client.close();
 }
}
