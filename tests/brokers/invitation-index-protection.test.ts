import test from 'node:test';
import assert from 'node:assert/strict';
import {invitationIndexesReady} from '../../lib/brokers/invitations';

const unique=[{name:'email_1',key:{email:1},unique:true},{name:'phone_1',key:{phone:1},unique:true}];
const state=(brokerIndexes:unknown[],privateIndexes:unknown[])=>({db:{collection:(name:string)=>({indexes:async()=>name==='crm-brokers'?brokerIndexes:privateIndexes})}}) as unknown as Parameters<typeof invitationIndexesReady>[0];
test('invitation creation fails closed if broker or registration data has a TTL index',async()=>{
  const ttl={name:'expires_1',key:{expires:1},expireAfterSeconds:0};
  assert.equal(await invitationIndexesReady(state(unique,[])),true);
  assert.equal(await invitationIndexesReady(state([],[])),false);
  await assert.rejects(invitationIndexesReady(state([...unique,ttl],[])),/TTL index/);
  await assert.rejects(invitationIndexesReady(state(unique,[ttl])),/TTL index/);
});
