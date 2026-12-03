import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizedBrokerCron,fortyEightHourPolicy,productionAutoDeletionPolicy} from '../../lib/brokers/auto-deletion';
import {brokerDeletionBlocker} from '../../lib/brokers/deletion';
import {brokerRetentionPolicySchema} from '../../lib/brokers/retention';

const now=Date.parse('2026-12-03T10:00:00Z');
const before=new Date(now-49*60*60*1000),early=new Date(now-47*60*60*1000);
const policy=brokerRetentionPolicySchema.parse({version:'SYNTHETIC TEST ONLY',approvedBy:'TEST',approvedAt:'2026-12-01T00:00:00.000Z',rules:{'expired-invitation':2,draft:2,rejected:null,terminated:2,replaced:null,unsafe:null},backupDispositionReference:'TEST',legalHoldProcedureReference:'TEST'});

test('48-hour clocks start at expiry, last draft update and documented relationship termination',()=>{
 assert.equal(fortyEightHourPolicy(policy,now),true);
 for(const broker of [
  {status:'invited',invitationExpiresAt:before},
  {status:'in-progress',updatedAt:before},
  {status:'registered',brokerId:'SYNTHETIC',relationshipTerminatedAt:before},
 ])assert.equal(brokerDeletionBlocker({...broker,legalHold:false},null,0,0,null,policy,now),null);
 for(const broker of [
  {status:'invited',invitationExpiresAt:early},
  {status:'in-progress',updatedAt:early},
  {status:'registered',brokerId:'SYNTHETIC',relationshipTerminatedAt:early},
 ])assert.notEqual(brokerDeletionBlocker({...broker,legalHold:false},null,0,0,null,policy,now),null);
 assert.match(brokerDeletionBlocker({status:'registered',brokerId:'SYNTHETIC',legalHold:false},null,0,0,null,policy,now)||'',/documented termination/);
});

test('documents, linked leads, holds, unapproved policy and incomplete invitation block deletion',()=>{
 const broker={status:'invited',invitationExpiresAt:before,legalHold:false};
 assert.match(brokerDeletionBlocker(broker,null,1,0,null,policy,now)||'',/documents/);
 assert.match(brokerDeletionBlocker(broker,null,0,1,null,policy,now)||'',/linked customer leads/);
 assert.match(brokerDeletionBlocker({...broker,legalHold:true},null,0,0,null,policy,now)||'',/hold/);
 assert.match(brokerDeletionBlocker(broker,{draft:{name:'saved'}},0,0,null,policy,now)||'',/draft/);
 assert.notEqual(brokerDeletionBlocker(broker,null,0,0,null,null,now),null);
 assert.equal(fortyEightHourPolicy({...policy,rules:{...policy.rules,draft:30}},now),false);
});

test('Production job remains disabled without exact deployment guard, policy and explicit switch',()=>{
 assert.equal(productionAutoDeletionPolicy({}),null);
 assert.equal(productionAutoDeletionPolicy({BROKER_AUTO_DELETE_ENABLED:'1',BROKER_AUTO_DELETE_POLICY_JSON:JSON.stringify(policy)}),null);
});

test('cron route rejects missing authorization and remains disabled with valid authorization',async()=>{
 const url='https://example.invalid/api/crm/broker-retention';
 assert.equal(authorizedBrokerCron(new Request(url),'s'.repeat(40)),false);
 assert.equal(authorizedBrokerCron(new Request(url,{headers:{authorization:'Bearer '+'s'.repeat(40)}}),'s'.repeat(40)),true);
 assert.equal(authorizedBrokerCron(new Request(url,{headers:{authorization:'Bearer '+'s'.repeat(39)+'x'}}),'s'.repeat(40)),false);
});
