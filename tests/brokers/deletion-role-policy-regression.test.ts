import test from 'node:test';
import assert from 'node:assert/strict';
import {approvedRegisteredBrokerDeletionPolicy,approvedBrokerDocumentDeletionPolicy,registeredBrokerDeletionAvailableToActor,brokerDocumentCascadeBlocker,instantBrokerDeletionBlocker} from '../../lib/brokers/deletion';
const offices=['6b013381e8ea01522b1d5752','6b0133b5e8ea01522b1d575b'];
const policy=approvedRegisteredBrokerDeletionPolicy(),documents=approvedBrokerDocumentDeletionPolicy();
test('legacy and explicit Super Admin get the same approved office deletion permission',()=>{
 for(const office of offices){for(const role of [undefined,'super-admin'])assert.equal(registeredBrokerDeletionAvailableToActor({role,active:true},office,policy),true);
  for(const role of ['team-leader','salesperson'])assert.equal(registeredBrokerDeletionAvailableToActor({role,active:true},office,policy),false);
  assert.equal(registeredBrokerDeletionAvailableToActor({role:'super-admin',active:false},office,policy),false);
 }
 assert.equal(registeredBrokerDeletionAvailableToActor({role:'super-admin'},'6b013381e8ea01522b1d9999',policy),false);
 assert.equal(registeredBrokerDeletionAvailableToActor({role:'super-admin'},null,policy),false);
});
test('registered disposable broker protection and document cascade policy remain scoped',()=>{
 for(const office of offices){const broker={status:'registered',office,brokerId:'OMN-SYNTHETIC',legalHold:false};assert.equal(instantBrokerDeletionBlocker(broker,null,0,0,Date.now(),policy),null);assert.match(instantBrokerDeletionBlocker({...broker,legalHold:true},null,0,0,Date.now(),policy)||'',/hold/i);assert.match(instantBrokerDeletionBlocker(broker,null,0,1,Date.now(),policy)||'',/linked customer leads/);const document={_id:'doc1',office,team:'team1',storageKey:'doc1',encryptionVersion:1};assert.equal(brokerDocumentCascadeBlocker({...broker,team:'team1'},[document],policy,documents),null);assert.match(brokerDocumentCascadeBlocker({...broker,team:'team1'},[{...document,legalHold:true}],policy,documents)||'',/hold/i)}
});
