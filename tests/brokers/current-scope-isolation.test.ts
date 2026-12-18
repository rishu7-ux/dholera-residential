import assert from 'node:assert/strict';
import test from 'node:test';
import {dynamicBrokerScope,brokerLeadScope} from '../../lib/brokers/scope';
const scopes=[
 {office:'6b013381e8ea01522b1d5752',team:'6b0133ebe8ea01522b1d576d'},
 {office:'6b0133b5e8ea01522b1d575b',team:'6b0146ce4d5bac775237223e'},
 {office:'6b20ddb2d98c1e04e7abb537',team:'6b20df3df3daafd38509197a'},
];
test('all current office identities retain salesperson and Team Leader isolation regardless of names',()=>{
 for(const scope of scopes){
  const seller={id:'synthetic-person',role:'salesperson',active:true,...scope};
  assert.deepEqual(dynamicBrokerScope(seller),{...scope,assignedSalesperson:seller.id});
  assert.deepEqual(brokerLeadScope(seller,x=>x),{...scope,assignedSalesperson:seller.id});
  assert.deepEqual(dynamicBrokerScope({...seller,role:'team-leader'}),scope);
  assert.deepEqual(brokerLeadScope({...seller,role:'team-leader'},x=>x),scope);
  assert.equal(dynamicBrokerScope({...seller,active:false}),null);
 }
 assert.equal(new Set(scopes.map(s=>s.office)).size,3);
});
test('individual salesperson scope stays tied to salesperson ID with no office or team',()=>{
 const seller={id:'6b1796bd2de59375bf6a4470',role:'salesperson',active:true,salespersonType:'individual'};
 const expected={office:null,team:null,assignedSalesperson:seller.id};
 assert.deepEqual(dynamicBrokerScope(seller),expected);
 assert.deepEqual(brokerLeadScope(seller,x=>x),expected);
 assert.deepEqual(dynamicBrokerScope({id:'synthetic-admin',role:'super-admin',active:true}),{});
});
