import test from 'node:test';
import assert from 'node:assert/strict';
import {planBrokerRecovery} from '../../lib/brokers/recovery-plan';
const ids=Array.from({length:7},(_,i)=>(i+1).toString(16).padStart(24,'0'));
test('recovery preparation preserves originals, blocks overwrite and duplicate IDs, and separates intentional deletion',()=>{
  const source=ids.map((_id,i)=>({_id,status:i===1?'registered':i===2?'in-progress':'invited',...(i===1||i===4?{brokerId:'ORIGINAL-ID'}:{}),email:`synthetic-${i}@example.invalid`,phone:`800000000${i}`,assignedSalesperson:'original',office:'original-office'}));
  const original=structuredClone(source);
  const activities=ids.filter((_,i)=>![2,5].includes(i)).map(broker=>({broker,type:'broker-auto-deleted'}));
  activities.push({broker:ids[5],type:'broker-deleted'});
  const result=planBrokerRecovery(source,[source[0]],activities);
  assert.deepEqual(result.map(row=>row.decision),['already-present','prepared','deletion-reason-unknown','prepared','conflict','manual-deletion-review','prepared']);
  assert.deepEqual(source,original);
});
test('registered records without an original Broker ID cannot be prepared',()=>{
  assert.equal(planBrokerRecovery([{_id:ids[0],status:'registered'}],[],[{broker:ids[0],type:'broker-auto-deleted'}])[0].decision,'conflict');
});
