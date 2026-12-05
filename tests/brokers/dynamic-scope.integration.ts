import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {brokerAssignment} from '../../lib/brokers/runtime';
import {createInvitation} from '../../lib/brokers/invitations';
import {requestOtp,verifyOtp,saveDraft} from '../../lib/brokers/registration';
import {dynamicBrokerScope} from '../../lib/brokers/scope';
import {manualLeadInputSchema,persistManualLead,ManualLeadBrokerError} from '../../lib/crm/manual-lead-policy';
import {registeredBrokerDeletionPermitted,approvedRegisteredBrokerDeletionPolicy} from '../../lib/brokers/deletion';
const uri=new URL(process.env.MONGODB_URI!);assert.equal(uri.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(uri.pathname,'/omana-phase5-crm-stage-20261017a');
const client=new mongoose.mongo.MongoClient(uri.toString());await client.connect();const db=client.db();assert.equal(db.databaseName,'omana-phase5-crm-stage-20261017a');
const objectId=(value?:string)=>new mongoose.mongo.ObjectId(value),run=randomUUID();
const users:mongoose.mongo.ObjectId[]=[],offices:mongoose.mongo.ObjectId[]=[],teams:mongoose.mongo.ObjectId[]=[],brokers:mongoose.mongo.ObjectId[]=[],leads:mongoose.mongo.ObjectId[]=[];
const initialCounters=await db.collection('crm-assignment-counters').find({}).toArray();
const captured:{kind:string;value?:string}[]=[];
const deliver=async(message:{kind:string;value?:string})=>{captured.push(message);return 'sent' as const};
try{
 const individualIds=[objectId(),objectId()];users.push(...individualIds);
 await db.collection('users').insertMany(individualIds.map((id,i)=>({_id:id,name:'SYNTHETIC individual',email:`dynamic-${run}-${i}@example.invalid`,role:'salesperson',salespersonType:'individual',active:true,eligibleForAssignment:true})));
 const office=objectId(),team=objectId(),seller=objectId(),leader=objectId();offices.push(office);teams.push(team);users.push(seller,leader);
 await db.collection('crm-offices').insertOne({_id:office,name:'SYNTHETIC dynamic office',code:'synthetic-'+run,active:true});
 await db.collection('users').insertMany([{_id:seller,name:'SYNTHETIC office seller',email:`dynamic-${run}-office@example.invalid`,role:'salesperson',office,team,active:true,eligibleForAssignment:true},{_id:leader,name:'SYNTHETIC leader',email:`dynamic-${run}-leader@example.invalid`,role:'team-leader',office,team,active:true}]);
 await db.collection('crm-teams').insertOne({_id:team,office,teamLeader:leader,salespeople:[seller],active:true});
 const cases=[...individualIds.map(id=>({actor:{id:String(id),role:'salesperson',salespersonType:'individual',active:true},office:null,team:null})),{actor:{id:String(seller),role:'salesperson',office:String(office),team:String(team),active:true},office,team}];
 const stateFor=(actor:typeof cases[number]['actor'])=>({actor,db,client,objectId,filter:Object.fromEntries(Object.entries(dynamicBrokerScope(actor)!).map(([k,v])=>[k,v===null?null:objectId(String(v))])),payload:null});
 for(const [index,c]of cases.entries()){
  const state=stateFor(c.actor);const mapping=await brokerAssignment(state as never,{});assert.ok(mapping);assert.equal(String(mapping.assignedSalesperson),String(c.actor.id));
  const input={name:'SYNTHETIC BROKER',agencyName:'TEST',email:`broker-dynamic-${run}-${index}@example.invalid`,phone:'999999990'+index};
  const id=await createInvitation(state as never,input,mapping,'https://test.invalid',deliver);brokers.push(objectId(id));
  const invitation=captured.at(-1)!;const token=new URL(invitation.value!).hash.slice(1);assert.equal(await requestOtp({db,client,objectId} as never,token,deliver),'sent');
  const session=await verifyOtp({db,client,objectId} as never,token,captured.at(-1)!.value!);assert.ok(session);
  const form={...input,address:'Synthetic TEST address',consent:true};
  await saveDraft({db,client,objectId} as never,session,form,true);
  const saved=await db.collection('crm-brokers').findOne({_id:objectId(id)});assert.ok(saved);assert.equal(saved.status,'registered');assert.equal(String(saved.invitedBy),c.actor.id);assert.equal(String(saved.assignedSalesperson),c.actor.id);assert.equal(saved.office?String(saved.office):null,c.office?String(c.office):null);
  assert.match(saved.brokerId,index<2?/^OMN-I[A-F0-9]{24}-BR-\d+$/:/^OMN-O[A-F0-9]{24}-BR-\d+$/);
  assert.equal(await db.collection('crm-brokers').countDocuments({_id:objectId(id),...stateFor(cases[(index+1)%cases.length].actor).filter}),0);
  const scope={officeId:c.office?String(c.office):'individual',teamId:c.team?String(c.team):'',salespeople:[{id:c.actor.id,name:'Synthetic'}]};
  const lead=manualLeadInputSchema.parse({name:'SYNTHETIC customer',phone:'988888880'+index,source:'Broker',brokerId:id,project:'omana-projects',officeId:scope.officeId,salespersonId:c.actor.id,consent:true,priority:'hot'});
  const leadId=await persistManualLead(db,client,lead,scope,c.actor.id,objectId,'salesperson');leads.push(objectId(leadId));
  const savedLead=await db.collection('central-leads').findOne({_id:objectId(leadId)});assert.equal(String(savedLead?.broker),id);assert.equal(String(savedLead?.brokerInvitedBy),c.actor.id);
  await assert.rejects(persistManualLead(db,client,{...lead,phone:'977777770'+index},scope,cases[(index+1)%cases.length].actor.id,objectId,'salesperson'),ManualLeadBrokerError);
  assert.equal(registeredBrokerDeletionPermitted(saved.office,approvedRegisteredBrokerDeletionPolicy()),false);
  await assert.rejects(saveDraft({db,client,objectId} as never,session,form,true));
 }
 const pending:{session:string;form:Record<string,unknown>}[]=[];
 for(let n=0;n<2;n++){
  const state=stateFor(cases[0].actor),mapping=await brokerAssignment(state as never,{});assert.ok(mapping);
  const form={name:'SYNTHETIC concurrent broker',agencyName:'TEST',email:`broker-dynamic-${run}-concurrent-${n}@example.invalid`,phone:'966666660'+n,address:'Synthetic address',consent:true};
  const id=await createInvitation(state as never,form,mapping,'https://test.invalid',deliver);brokers.push(objectId(id));const token=new URL(captured.at(-1)!.value!).hash.slice(1);
  await requestOtp({db,client,objectId} as never,token,deliver);const secure=await verifyOtp({db,client,objectId} as never,token,captured.at(-1)!.value!);assert.ok(secure);pending.push({session:secure,form});
 }
 await Promise.all(pending.map(p=>saveDraft({db,client,objectId} as never,p.session,p.form,true)));
 const registered=await db.collection('crm-brokers').find({_id:{$in:brokers}}).toArray();
 assert.equal(registered.length,5);assert.equal(new Set(registered.map(b=>b.brokerId)).size,5);
 assert.deepEqual(await db.collection('crm-assignment-counters').find({}).toArray(),initialCounters);
 console.log(JSON.stringify({result:'PASS',completeWorkflows:5,individuals:2,dynamicOffice:1,invitationOtpRegistration:true,concurrentIdAllocation:true,brokerIdsUnique:true,brokerLinkedLeads:true,crossScopeDenied:true,originalInviterPreserved:true,deletionPoliciesNotBroadened:true,externalEmails:0}));
}finally{
 if(leads.length){await db.collection('crm-activities').deleteMany({lead:{$in:leads}});await db.collection('crm-assignment-notifications').deleteMany({lead:{$in:leads}});await db.collection('central-leads').deleteMany({_id:{$in:leads}})}
 for(const name of ['crm-broker-private','crm-broker-activities','crm-broker-documents'])await db.collection(name).deleteMany({broker:{$in:brokers}});
 await db.collection('crm-brokers').deleteMany({_id:{$in:brokers}});await db.collection('users').deleteMany({_id:{$in:users}});await db.collection('crm-teams').deleteMany({_id:{$in:teams}});await db.collection('crm-offices').deleteMany({_id:{$in:offices}});
 await db.collection('crm-broker-counters').deleteMany({_id:{$in:[...offices,...users.map(id=>'individual:'+id)]} as never});
 assert.equal(await db.collection('crm-brokers').countDocuments({_id:{$in:brokers}}),0);await client.close();
}
