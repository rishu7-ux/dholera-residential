import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {authorizedManualAssignment,ManualLeadBrokerError,ManualLeadDuplicateError,manualLeadInputSchema,persistManualLead} from '../../lib/crm/manual-lead-policy';
import {originalBrokerInviters} from '../../lib/brokers/attribution';
import {prepareNoidaLocalStagingEnvironment,resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';

const secret=execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const target=new URL(secret);
assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');
assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
target.searchParams.set('authSource','admin');
target.searchParams.set('w','majority');
target.searchParams.set('tls','true');
const uri=resolveNoidaStagingMongoUri(prepareNoidaLocalStagingEnvironment({...process.env,NOIDA_LOCAL_STAGING_MODE:'1',MONGODB_URI:target.toString(),PAYLOAD_SECRET:randomBytes(48).toString('hex'),NOIDA_SMTP_DELIVERY_ENABLED:'0',CRM_EMAIL_NOTIFICATIONS_ENABLED:'0',BROKER_TEST_EMAIL_ENABLED:'0'}));
assert.ok(uri);
const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000});
const objectId=(value?:string)=>new mongoose.mongo.ObjectId(value);
const offices=[objectId(),objectId()];
const teams=[objectId(),objectId()];
const inviters=[objectId(),objectId()];
const otherSalespeople=[objectId(),objectId()];
const brokerIds=[objectId(),objectId()];
const leadIds:mongoose.mongo.ObjectId[]=[];
let connected=false;
let checks=0;
try {
  await client.connect();
  connected=true;
  const db=client.db('omana-phase5-crm-stage-20261017a');
  for(let i=0;i<2;i++)await db.collection('crm-brokers').insertOne({_id:brokerIds[i],name:'Synthetic broker',agencyName:'TEST only',email:`synthetic-${brokerIds[i]}@example.invalid`,phone:`90${String(Date.now()).slice(-7)}${i}`,brokerId:`TEST-${i}-${Date.now()}`,status:'registered',office:offices[i],team:teams[i],assignedSalesperson:otherSalespeople[i],invitedBy:inviters[i],revision:0,createdAt:new Date()});
  const before=await db.collection('crm-assignment-counters').countDocuments({});
  for(let i=0;i<2;i++){
    const scope={officeId:String(offices[i]),teamId:String(teams[i]),salespeople:[{id:String(inviters[i]),name:'Synthetic inviter'},{id:String(otherSalespeople[i]),name:'Synthetic colleague'}]};
    assert.ok(authorizedManualAssignment([scope],'salesperson',String(inviters[i]),String(offices[i]),String(inviters[i])));checks++;
    assert.equal(authorizedManualAssignment([scope],'salesperson',String(inviters[i]),String(offices[i]),String(otherSalespeople[i])),undefined);checks++;
    const input=manualLeadInputSchema.parse({brokerId:String(brokerIds[i]),name:'Synthetic Broker Lead',phone:`98${String(Date.now()).slice(-8)}`.slice(0,9)+i,source:'Broker',project:'omana-projects',consent:true,officeId:String(offices[i]),salespersonId:String(inviters[i])});
    const created=await persistManualLead(db,client,input,scope,String(inviters[i]),objectId,'salesperson');
    leadIds.push(objectId(created));
    const saved=await db.collection('central-leads').findOne({_id:objectId(created)});
    assert.equal(String(saved?.broker),String(brokerIds[i]));assert.equal(String(saved?.brokerInvitedBy),String(inviters[i]));checks+=2;
    await assert.rejects(persistManualLead(db,client,input,scope,String(inviters[i]),objectId,'salesperson'),ManualLeadDuplicateError);checks++;
    const unauthorized=manualLeadInputSchema.parse({...input,phone:`97${String(Date.now()).slice(-8)}`.slice(0,9)+i});
    await assert.rejects(persistManualLead(db,client,unauthorized,scope,String(otherSalespeople[i]),objectId,'salesperson'),ManualLeadBrokerError);checks++;
    const cross=manualLeadInputSchema.parse({...unauthorized,brokerId:String(brokerIds[1-i])});
    await assert.rejects(persistManualLead(db,client,cross,scope,String(inviters[i]),objectId,'salesperson'),ManualLeadBrokerError);checks++;
    for(const [role,prefix,assignee] of [['team-leader','96',otherSalespeople[i]],['super-admin','95',inviters[i]]] as const){
      const delegated=manualLeadInputSchema.parse({...input,phone:`${prefix}${String(Date.now()).slice(-8)}`.slice(0,9)+i,salespersonId:String(assignee)});
      assert.ok(authorizedManualAssignment([scope],role,String(objectId()),String(offices[i]),String(assignee)));checks++;
      const id=await persistManualLead(db,client,delegated,scope,String(objectId()),objectId,role);leadIds.push(objectId(id));
      const saved=await db.collection('central-leads').findOne({_id:objectId(id)});
      assert.equal(String(saved?.brokerInvitedBy),String(inviters[i]));assert.equal(String(saved?.assignedSalesperson),String(assignee));checks+=2;
    }
    await db.collection('crm-brokers').updateOne({_id:brokerIds[i]},{$unset:{invitedBy:''}});
    await db.collection('crm-broker-activities').insertOne({broker:brokerIds[i],type:'reassigned',details:{from:String(inviters[i]),to:String(otherSalespeople[i])},createdAt:new Date(),updatedAt:new Date()});
    const legacy=await db.collection('crm-brokers').findOne({_id:brokerIds[i]});
    assert.equal((await originalBrokerInviters(db,[legacy!])).get(String(brokerIds[i])),String(inviters[i]));checks++;
    const legacyInput=manualLeadInputSchema.parse({...input,phone:`94${String(Date.now()).slice(-8)}`.slice(0,9)+i});
    const legacyLead=await persistManualLead(db,client,legacyInput,scope,String(inviters[i]),objectId,'salesperson');leadIds.push(objectId(legacyLead));
    assert.equal(String((await db.collection('central-leads').findOne({_id:objectId(legacyLead)}))?.brokerInvitedBy),String(inviters[i]));checks++;
    await assert.rejects(persistManualLead(db,client,{...legacyInput,phone:`93${String(Date.now()).slice(-8)}`.slice(0,9)+i},scope,String(otherSalespeople[i]),objectId,'salesperson'),ManualLeadBrokerError);checks++;
  }
  assert.equal(await db.collection('crm-assignment-counters').countDocuments({}),before);checks++;
  assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:{$in:brokerIds},type:'lead-linked'}),8);checks++;
  console.log(`PASS ${checks} Broker lead source TEST assertions, Noida and Ahmedabad synthetic scopes`);
}finally{
  if(connected){
    const db=client.db('omana-phase5-crm-stage-20261017a');
    await db.collection('crm-activities').deleteMany({lead:{$in:leadIds}});
    await db.collection('crm-assignment-notifications').deleteMany({lead:{$in:leadIds}});
    await db.collection('central-leads').deleteMany({_id:{$in:leadIds}});
    await db.collection('crm-broker-activities').deleteMany({broker:{$in:brokerIds}});
    await db.collection('crm-brokers').deleteMany({_id:{$in:brokerIds}});
  }
  await client.close();
}
