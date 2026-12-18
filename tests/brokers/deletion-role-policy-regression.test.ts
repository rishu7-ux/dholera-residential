import test from 'node:test';
import assert from 'node:assert/strict';
import {recycleBroker,restoreBroker,BrokerRecycleError} from '../../lib/brokers/recycle-bin';
import {changeLeadRecycleState,LeadRecycleError} from '../../lib/crm/recycle-bin';
const id='0123456789abcdef01234567';
test('staff and inactive administrators cannot delete or restore either record type',async()=>{
 for(const actor of [{id,role:'salesperson',active:true},{id,role:'team-leader',active:true},{id,role:'super-admin',active:false}]){
  const state={actor} as Parameters<typeof recycleBroker>[0];
  await assert.rejects(recycleBroker(state,id,0,'SYNTHETIC reason'),BrokerRecycleError);
  await assert.rejects(restoreBroker(state,id,1),BrokerRecycleError);
  await assert.rejects(changeLeadRecycleState(state,id,'delete','SYNTHETIC reason'),LeadRecycleError);
  await assert.rejects(changeLeadRecycleState(state,id,'restore'),LeadRecycleError);
 }
});
test('malformed revisions and deletion reasons are rejected before database access',async()=>{
 const state={actor:{id,role:'super-admin',active:true}} as Parameters<typeof recycleBroker>[0];
 await assert.rejects(recycleBroker(state,id,NaN,'SYNTHETIC reason'),BrokerRecycleError);
 await assert.rejects(recycleBroker(state,id,0,''),BrokerRecycleError);
 await assert.rejects(restoreBroker(state,'invalid',1),BrokerRecycleError);
 await assert.rejects(changeLeadRecycleState(state,id,'delete',''),LeadRecycleError);
});
