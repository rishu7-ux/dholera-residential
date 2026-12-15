import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
import {sheetsLead} from '../../lib/crm/meta-sheets';
import {contactNoticeSha256} from '../../lib/crm/meta-sheets-consent';
import {globalRotation} from '../../lib/crm/global-rotation';
const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);const target=new URL(uri);assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
const {ingestVerifiedMetaLead}=await import('../../lib/crm/meta-internal');const {metaKey}=await import('../../lib/crm/meta-lead-input');
const dbClient=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000}),oid=()=>new mongoose.mongo.ObjectId(),officeIds=[oid(),oid()],teamIds=[oid(),oid()],userIds=[oid(),oid()],leaderIds=[oid(),oid()],marker=randomUUID(),leadIds:string[]=[],emails:string[]=[];
let db:mongoose.mongo.Db|undefined,sessionCreated=false;
try{
 await dbClient.connect();db=dbClient.db();assert.equal(db.databaseName,'omana-phase5-crm-stage-20261017a');
 const setting=await db.collection('crm-assignment-settings').findOne({key:'global'});assert.ok(!setting||setting.mode==='automatic-equal','TEST assignment mode must already be automatic');
 const names=['noida','ahmedabad'];
 for(let i=0;i<2;i++){await db.collection('users').insertOne({_id:leaderIds[i],name:'SYNTHETIC OTP LEADER '+marker,email:`synthetic-otp-${marker}-leader-${i}@example.invalid`,role:'team-leader',active:true,office:officeIds[i],team:teamIds[i]});await db.collection('crm-offices').insertOne({_id:officeIds[i],name:'SYNTHETIC OTP '+marker+' '+names[i],code:'synthetic-'+names[i]+'-'+marker,active:true});await db.collection('crm-teams').insertOne({_id:teamIds[i],office:officeIds[i],name:'SYNTHETIC OTP '+marker,teamLeader:leaderIds[i],salespeople:[userIds[i]],active:true});await db.collection('users').insertOne({_id:userIds[i],name:'SYNTHETIC OTP '+marker,email:`synthetic-otp-${marker}-${i}@example.invalid`,role:'salesperson',office:officeIds[i],team:teamIds[i],active:true,eligibleForAssignment:true,rotationOrder:1});}
 const offices=await db.collection('crm-offices').find({active:true}).toArray(),teams=await db.collection('crm-teams').find({active:true}).toArray(),users=await db.collection('users').find({role:'salesperson',active:true,eligibleForAssignment:true}).toArray();
 const om=new Map(offices.map(x=>[String(x._id),x])),tm=new Map(teams.map(x=>[String(x._id),x]));
 const eligible=users.filter(p=>p.salespersonType==='individual'?!p.office&&!p.team:om.has(String(p.office))&&tm.has(String(p.team))&&String(tm.get(String(p.team))!.office)===String(p.office)&&tm.get(String(p.team))!.salespeople?.some((id:unknown)=>String(id)===String(p._id)));
 const cycle=globalRotation(eligible.map(p=>({id:String(p._id),officeId:p.office?String(p.office):undefined,officeCode:om.get(String(p.office))?.code,teamId:p.team?String(p.team):undefined,salespersonType:p.salespersonType,rotationOrder:p.rotationOrder,email:p.email})));
 assert.ok(cycle.some(p=>p.id===String(userIds[0]))&&cycle.some(p=>p.id===String(userIds[1])));assert.ok(cycle.length<=100,'TEST roster too large for bounded synthetic verification');
 const before=Number((await db.collection('crm-assignment-counters').findOne({key:'crm-global-equal-distribution-v1',office:null}))?.sequence||0),seen=new Set<string>();
 const form='990000000000009',cutoff=new Date(Date.now()-60000).toISOString();const policy=JSON.stringify({[form]:{verified:true,column:'synthetic_contact',affirmativeAnswer:'Yes, I agree',negativeAnswer:'No, I do not agree',disclosureVersion:'SYNTHETIC ONLY',disclosureSha256:contactNoticeSha256}});
 for(let i=0;i<cycle.length;i++){
  const id=String(800000000000000+randomBytes(6).readUIntBE(0,6));leadIds.push(id);const phone='9'+String(randomBytes(5).readUIntBE(0,5)%1000000000).padStart(9,'0'),email=`synthetic-otp-${marker}-${i}@example.invalid`;emails.push(email);
  const row={id,form_id:form,created_time:new Date().toISOString(),full_name:'SYNTHETIC OTP '+marker,phone_number:phone,email,synthetic_contact:'Yes, I agree'};
  const env={META_SHEETS_APPROVED_FORM_IDS:form,META_SHEETS_TEST_LEAD_IDS:id,META_SHEETS_NOT_BEFORE:cutoff,META_SHEETS_QUESTION_CONSENT_POLICIES:policy};const input=sheetsLead({row},env);process.env.META_TEST_ONLY='1';process.env.META_TEST_LEAD_IDS=id;sessionCreated=true;
  const inserted=await ingestVerifiedMetaLead(input);assert.equal(inserted.duplicate,false);const saved:mongoose.mongo.WithId<mongoose.mongo.Document>|null=await db.collection('central-leads').findOne({idempotencyKey:metaKey(id)});assert.ok(saved);assert.equal(String(saved.assignedSalesperson),cycle[(before+i)%cycle.length].id);assert.equal(saved.attribution.consentEvidence.question.answer,'Yes, I agree');
  if(userIds.some(p=>String(p)===String(saved.assignedSalesperson)))seen.add(String(saved.office));
  if(i===0){const counter:unknown=(await db.collection('crm-assignment-counters').findOne({key:'crm-global-equal-distribution-v1',office:null}))?.sequence;const repeat=await ingestVerifiedMetaLead(input);assert.equal(repeat.duplicate,true);assert.equal((await db.collection('crm-assignment-counters').findOne({key:'crm-global-equal-distribution-v1',office:null}))?.sequence,counter);}
 }
 assert.deepEqual([...seen].sort(),officeIds.map(String).sort());console.log(JSON.stringify({result:'PASS',database:'isolated TEST',syntheticLeads:leadIds.length,noidaAndAhmedabad:'synthetic offices PASS',consent:'synthetic policy only',duplicateNoAdvance:'PASS',assignment:'full rotation checked',counter:'advanced; not reset'}));
}finally{
 if(db){const leads=await db.collection('central-leads').find({idempotencyKey:{$in:leadIds.map(metaKey)},email:{$in:emails}},{projection:{_id:1}}).toArray(),ids=leads.map(x=>x._id);await db.collection('crm-activities').deleteMany({lead:{$in:ids}});await db.collection('central-leads').deleteMany({_id:{$in:ids},email:{$in:emails}});await db.collection('users').deleteMany({_id:{$in:[...userIds,...leaderIds]},email:{$regex:`^synthetic-otp-${marker}`}});await db.collection('crm-teams').deleteMany({_id:{$in:teamIds},name:'SYNTHETIC OTP '+marker});await db.collection('crm-offices').deleteMany({_id:{$in:officeIds},name:{$regex:'^SYNTHETIC OTP '+marker}});assert.equal(await db.collection('central-leads').countDocuments({_id:{$in:ids}}),0);console.log('PASS exact synthetic fixture cleanup; TEST counter preserved');}
 await dbClient.close();await mongoose.disconnect();if(!sessionCreated)console.log('No lead ingestion performed');
}
