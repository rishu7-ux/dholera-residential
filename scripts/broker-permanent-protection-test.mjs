import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {prepareNoidaLocalStagingEnvironment} from '../lib/noida-staging-runtime.ts';
import {brokerCollections,brokerTtlPlan} from '../lib/brokers/index-protection.ts';
import {createInvitation,resendInvitation} from '../lib/brokers/invitations.ts';

const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
uri.searchParams.set('authSource','admin');uri.searchParams.set('w','majority');uri.searchParams.set('tls','true');
Object.assign(process.env,prepareNoidaLocalStagingEnvironment({...process.env,NOIDA_LOCAL_STAGING_MODE:'1',MONGODB_URI:uri.toString(),PAYLOAD_SECRET:randomBytes(48).toString('hex'),NOIDA_SMTP_DELIVERY_ENABLED:'0',CRM_EMAIL_NOTIFICATIONS_ENABLED:'0',BROKER_TEST_EMAIL_ENABLED:'0'}));
const target=new URL(process.env.MONGODB_URI);
assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');
assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
const client=new mongoose.mongo.MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
const ids=[];
try{
  await client.connect();const db=client.db(target.pathname.slice(1));
  const existing=new Set((await db.listCollections({},{nameOnly:true}).toArray()).map(item=>item.name));
  const indexes={};for(const name of brokerCollections)indexes[name]=existing.has(name)?await db.collection(name).indexes():[];
  assert.deepEqual(brokerTtlPlan(indexes),[],'TEST broker-specific TTL index must be reviewed before persistence verification');
  const offices=await db.collection('crm-offices').find({},{projection:{_id:1,code:1}}).toArray();
  assert.ok(offices.length>0);
  const suffix=randomBytes(5).toString('hex');let serial=0;
  for(const office of offices){
    const team=await db.collection('crm-teams').findOne({office:office._id},{projection:{_id:1}});
    const assignedSalesperson=new mongoose.mongo.ObjectId();
    const actor=new mongoose.mongo.ObjectId();
    const filter={office:office._id,team:team?._id||null,assignedSalesperson};
    const state={db,client,objectId:id=>new mongoose.mongo.ObjectId(id),actor:{id:String(actor),role:'salesperson'},filter};
    for(const [status,days] of [['invited',2.1],['in-progress',31],['registered',366]]){
      serial++;let _id=new mongoose.mongo.ObjectId();const old=new Date(Date.now()-days*86400000);
      const email=`broker-permanence-${suffix}-${serial}@example.invalid`,phone='8'+String(BigInt('0x'+suffix)+BigInt(serial)).slice(-9).padStart(9,'0');
      const originalBrokerId=status==='registered'?`SYNTHETIC-PERSIST-${suffix}-${serial}`:undefined;
      if(status==='invited'){
        _id=new mongoose.mongo.ObjectId(await createInvitation(state,{name:'SYNTHETIC RETENTION TEST',agencyName:'SYNTHETIC ONLY',email,phone},filter,'https://synthetic.example.invalid',async()=> 'sent'));
        await db.collection('crm-brokers').updateOne({_id},{$set:{createdAt:old,updatedAt:old,invitationExpiresAt:old}});
      }else await db.collection('crm-brokers').insertOne({_id,name:'SYNTHETIC RETENTION TEST',agencyName:'SYNTHETIC ONLY',email,phone,office:office._id,team:team?._id||null,assignedSalesperson,invitedBy:actor,status,...(originalBrokerId?{brokerId:originalBrokerId}:{}),legalHold:false,revision:0,createdAt:old,updatedAt:old,invitationExpiresAt:old});
      ids.push(_id);
      if(status==='invited')await assert.rejects(createInvitation(state,{name:'SYNTHETIC DUPLICATE',agencyName:'SYNTHETIC ONLY',email,phone},filter,'https://synthetic.example.invalid',async()=> 'sent'),error=>error.code===11000);
      if(status==='in-progress')await db.collection('crm-broker-private').insertOne({broker:_id,tokenHash:'0'.repeat(64),tokenExpiresAt:old,failedAttempts:0,draft:{name:'SYNTHETIC SAVED DRAFT'},createdAt:old,updatedAt:old});
      const saved=await db.collection('crm-brokers').findOne({_id});
      assert.equal(saved?.status,status);assert.equal(String(saved.assignedSalesperson),String(assignedSalesperson));assert.equal(saved.brokerId,originalBrokerId);
      if(status==='invited'){
        await resendInvitation(state,String(_id),0,'https://synthetic.example.invalid',async()=> 'sent');
        assert.equal(await db.collection('crm-brokers').countDocuments({email}),1);
        assert.equal((await db.collection('crm-brokers').findOne({_id}))?.status,'invited');
      }
    }
  }
  assert.equal(await db.collection('crm-brokers').countDocuments({_id:{$in:ids}}),ids.length);
  console.log(JSON.stringify({result:'PASS',environment:'isolated TEST',offices:offices.length,agedBrokerFixtures:ids.length,ages:['49+ hours','31 days','366 days'],states:['invited','in-progress','registered'],expiredInvitationRenewedInPlace:true,brokerSpecificTtlIndexes:0}));
}finally{
  if(ids.length){const db=client.db(target.pathname.slice(1));await db.collection('crm-broker-activities').deleteMany({broker:{$in:ids}});await db.collection('crm-broker-private').deleteMany({broker:{$in:ids}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});assert.equal(await db.collection('crm-brokers').countDocuments({_id:{$in:ids}}),0);console.log('Exact-ID synthetic TEST cleanup PASS');}
  await client.close();
}
