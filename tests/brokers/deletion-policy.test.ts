import test from 'node:test';
import assert from 'node:assert/strict';
import {brokerDeletionBlocker,deleteEligibleBroker,BrokerDeletionBlocked} from '../../lib/brokers/deletion';
import {brokerRetentionPolicySchema} from '../../lib/brokers/retention';
import type {brokerContext} from '../../lib/brokers/runtime';

const now=Date.parse('2026-12-03T10:00:00Z');
const old=new Date(now-400*86400000),expired=new Date(now-40*86400000);
const broker={status:'invited',legalHold:false,invitationExpiresAt:expired,revision:1};
const activity={createdAt:old};
const policy=brokerRetentionPolicySchema.parse({version:'SYNTHETIC ONLY',approvedBy:'TEST',approvedAt:'2026-01-01T00:00:00.000Z',rules:{'expired-invitation':30,draft:30,rejected:90,terminated:180,replaced:7,unsafe:0},backupDispositionReference:'TEST',legalHoldProcedureReference:'TEST'});
test('only an expired, cleared invitation beyond activity retention may be deleted',()=>{
 assert.equal(brokerDeletionBlocker(broker,null,0,0,activity,policy,now),null);
 assert.match(brokerDeletionBlocker(broker,null,0,0,activity,null,now)||'',/approved retention/);
 assert.match(brokerDeletionBlocker({...broker,legalHold:undefined},null,0,0,activity,policy,now)||'',/Legal hold/);
 assert.match(brokerDeletionBlocker({...broker,status:'registered'},null,0,0,activity,policy,now)||'',/Active or registered/);
 assert.match(brokerDeletionBlocker(broker,null,1,0,activity,policy,now)||'',/documents/);
 assert.match(brokerDeletionBlocker(broker,null,0,1,activity,policy,now)||'',/linked customer leads/);
 assert.match(brokerDeletionBlocker(broker,{draft:{name:'saved'}},0,0,activity,policy,now)||'',/draft/);
 assert.match(brokerDeletionBlocker({...broker,invitationExpiresAt:new Date(now-20*86400000)},null,0,0,activity,policy,now)||'',/retention period/);
 assert.match(brokerDeletionBlocker(broker,null,0,0,{createdAt:new Date(now-10*86400000)},policy,now)||'',/activity retention/);
});
test('in-progress and terminated registered brokers require their own retention clocks',()=>{
 assert.equal(brokerDeletionBlocker({...broker,status:'in-progress',updatedAt:old},{draft:{name:'saved'}},0,0,activity,policy,now),null);
 assert.match(brokerDeletionBlocker({...broker,status:'in-progress',updatedAt:new Date(now-5*86400000)},null,0,0,activity,policy,now)||'',/draft retention/);
 assert.equal(brokerDeletionBlocker({...broker,status:'registered',brokerId:'SYNTHETIC',relationshipTerminatedAt:old},null,0,0,activity,policy,now),null);
 assert.match(brokerDeletionBlocker({...broker,status:'registered',brokerId:'SYNTHETIC'},null,0,0,activity,policy,now)||'',/documented termination/);
});
test('server mutation rejects Team Leader and Salesperson before any database read',async()=>{
 for(const role of ['team-leader','salesperson']){
  const state={actor:{id:'6b0146ce4d5bac775237223e',role,active:true}} as unknown as NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
  await assert.rejects(deleteEligibleBroker(state,'6b0146ce4d5bac775237223e',1),BrokerDeletionBlocked);
 }
});
