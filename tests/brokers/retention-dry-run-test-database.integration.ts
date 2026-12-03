/** Exact-ID synthetic TEST fixtures. The Dry Run receives read methods only. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
import {brokerRetentionDryRun} from '../../lib/brokers/retention-dry-run';

const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);
const target=new URL(uri);assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');assert.equal(process.env.VERCEL,undefined);
const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000});
const oid=()=>new mongoose.mongo.ObjectId(),ids=Array.from({length:12},oid),leadId=oid(),run=randomBytes(8).toString('hex');
const old=new Date(Date.now()-49*3600000),recent=new Date(Date.now()-47*3600000);
let connected=false,cleaned=false;
try{
 await client.connect();connected=true;const db=client.db(target.pathname.slice(1));
 const offices=await Promise.all(['noida','ahmedabad'].map(code=>db.collection('crm-offices').findOne({code,active:true},{projection:{_id:1}})));assert.ok(offices.every(Boolean));
 const readOnly={db:{collection:(name:string)=>{const collection=db.collection(name);return {find:collection.find.bind(collection),aggregate:collection.aggregate.bind(collection)};}}} as unknown as Parameters<typeof brokerRetentionDryRun>[0];
 const baseline=await brokerRetentionDryRun(readOnly,'all');
 for(let i=0;i<ids.length;i++){
  const office=offices[Math.floor(i/6)]!._id,status=[2,3].includes(i)?'registered':i===1?'in-progress':'invited';
  await db.collection('crm-brokers').insertOne({_id:ids[i],office,team:oid(),assignedSalesperson:oid(),name:'SYNTHETIC RETENTION DRY RUN',agencyName:'SYNTHETIC',email:`retention-report-${run}-${i}@example.invalid`,phone:`78${randomBytes(4).readUInt32BE().toString().padStart(8,'0').slice(0,8)}`,status,revision:0,...(i===4?{legalHold:true}:i===10?{}:{legalHold:false}),...(status==='registered'?{brokerId:`SYNTHETIC-REPORT-${run}-${i}`}:{}),...(i===2?{relationshipTerminatedAt:old}:{}),invitationExpiresAt:i===11?recent:old,createdAt:old,updatedAt:old});
  await db.collection('crm-broker-private').insertOne({_id:oid(),broker:ids[i],...(i===8?{draft:{name:'SYNTHETIC'}}:{}),createdAt:old,updatedAt:old});
  await db.collection('crm-broker-activities').insertOne({_id:oid(),broker:ids[i],office,type:'invitation-created',createdAt:old,updatedAt:old});
 }
 await db.collection('crm-broker-documents').insertOne({_id:oid(),broker:ids[5],kind:'pan',createdAt:old,updatedAt:old});
 await db.collection('central-leads').insertOne({_id:leadId,broker:ids[7],name:'SYNTHETIC RETENTION DRY RUN',office:offices[1]!._id,createdAt:old,updatedAt:old});
 await db.collection('crm-broker-activities').insertOne({_id:oid(),broker:ids[9],office:offices[1]!._id,type:'hold-recorded',legalHold:true,createdAt:old,updatedAt:old});
 await db.collection('crm-broker-activities').insertOne({_id:oid(),broker:ids[10],office:offices[1]!._id,type:'lead-linked',createdAt:old,updatedAt:old});
 const activityBefore=await db.collection('crm-broker-activities').countDocuments({broker:{$in:ids}});
 const report=await brokerRetentionDryRun(readOnly,'all');
 assert.equal(report.total.total-baseline.total.total,12);assert.equal(report.total.conditionallyEligible-baseline.total.conditionallyEligible,4);assert.equal(report.total.blocked-baseline.total.blocked,8);
 assert.equal(report.offices.noida.conditionallyEligible-baseline.offices.noida.conditionallyEligible,3);assert.equal(report.offices.ahmedabad.conditionallyEligible-baseline.offices.ahmedabad.conditionallyEligible,1);
 for(const reason of ['active-registered-broker','legal-hold','retained-document','linked-customer-lead','saved-registration-draft','activity-legal-hold','hold-clearance-unknown','within-48-hours'])assert.ok((report.total.blockers[reason]||0)-(baseline.total.blockers[reason]||0)>=1,reason);
 const noida=await brokerRetentionDryRun(readOnly,'noida');assert.equal(noida.total.total-baseline.offices.noida.total,6);assert.equal(noida.offices.ahmedabad.total,0);
 const ahmedabad=await brokerRetentionDryRun(readOnly,'ahmedabad');assert.equal(ahmedabad.total.total-baseline.offices.ahmedabad.total,6);assert.equal(ahmedabad.offices.noida.total,0);
 assert.equal(await db.collection('crm-brokers').countDocuments({_id:{$in:ids}}),12);
 assert.equal(await db.collection('central-leads').countDocuments({_id:leadId}),1);
 assert.equal(await db.collection('crm-broker-documents').countDocuments({broker:ids[5]}),1);
 assert.equal(await db.collection('crm-broker-activities').countDocuments({broker:{$in:ids}}),activityBefore);
 console.log('PASS TEST: 12 synthetic brokers; 4 conditional eligible, 8 blocked; office scope, holds, lead/document/draft/activity protection; Dry Run read-only');
}finally{
 try{if(connected){const db=client.db(target.pathname.slice(1));await db.collection('central-leads').deleteOne({_id:leadId});for(const name of ['crm-broker-private','crm-broker-activities','crm-broker-documents'])await db.collection(name).deleteMany({broker:{$in:ids}});await db.collection('crm-brokers').deleteMany({_id:{$in:ids}});cleaned=true;}}
 finally{await client.close();console.log('TEST exact-ID fixture cleanup '+(cleaned?'PASS':'INCOMPLETE'));}
}
