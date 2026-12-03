import test from 'node:test';
import assert from 'node:assert/strict';
import {brokerDryRunBlockers,handleBrokerRetentionDryRun} from '../../lib/brokers/retention-dry-run';
import type {brokerContext} from '../../lib/brokers/runtime';

type State=NonNullable<Awaited<ReturnType<typeof brokerContext>>>;
const now=Date.parse('2026-12-03T12:00:00Z'),old=new Date(now-49*3600000),recent=new Date(now-47*3600000);
const base={office:'noida',status:'invited',legalHold:false,revision:0,brokerId:null,submittedAt:null,invitationExpiresAt:old,updatedAt:old,relationshipTerminatedAt:null,hasDraft:false,hasDocument:false,hasLead:false,hasLinkedActivity:false,hasActivityHold:false};

test('48-hour Dry Run protects active brokers and every preservation blocker',()=>{
 assert.deepEqual(brokerDryRunBlockers(base,now),[]);
 assert.deepEqual(brokerDryRunBlockers({...base,invitationExpiresAt:recent},now),['within-48-hours']);
 assert.deepEqual(brokerDryRunBlockers({...base,status:'in-progress',updatedAt:old},now),[]);
 assert.deepEqual(brokerDryRunBlockers({...base,status:'registered',brokerId:'OMN-NOI-BR-1'},now),['active-registered-broker']);
 assert.deepEqual(brokerDryRunBlockers({...base,status:'registered',brokerId:'OMN-NOI-BR-1',relationshipTerminatedAt:old},now),[]);
 for(const [field,reason] of [['hasDocument','retained-document'],['hasLead','linked-customer-lead'],['hasLinkedActivity','linked-customer-lead'],['hasActivityHold','activity-legal-hold'],['hasDraft','saved-registration-draft']] as const)
  assert.ok(brokerDryRunBlockers({...base,[field]:true},now).includes(reason));
 assert.ok(brokerDryRunBlockers({...base,legalHold:true},now).includes('legal-hold'));
 assert.ok(brokerDryRunBlockers({...base,legalHold:undefined},now).includes('hold-clearance-unknown'));
});

test('route rejects unauthenticated and non-admin roles before database reads',async()=>{
 const request=new Request('https://example.invalid/api/crm/broker-retention/dry-run');
 assert.equal((await handleBrokerRetentionDryRun(request,async()=>null)).status,401);
 for(const actor of [{role:'salesperson',active:true},{role:'team-leader',active:true},{role:'super-admin',active:false}]){
  const state={actor,db:{collection:()=>{throw Error('Database must not be read')}}} as unknown as State;
  assert.equal((await handleBrokerRetentionDryRun(request,async()=>state)).status,403);
 }
});

test('authorized office filter returns only aggregate counts, no identities or mutation',async()=>{
 const offices=[{_id:'office-noida',code:'noida'},{_id:'office-ahmedabad',code:'ahmedabad'}];
 const rows=[{...base,office:'office-noida'},{...base,office:'office-ahmedabad',status:'registered',brokerId:'OMN-AHM-BR-1',relationshipTerminatedAt:null}];
 let reads=0;
 const db={collection:(name:string)=>{
  if(name==='crm-offices')return {find:()=>({toArray:async()=>{reads++;return offices}})};
  if(name==='crm-brokers')return {aggregate:()=>{reads++;return rows.filter(row=>row.office==='office-noida')}};
  throw Error('Only read collections are available');
 }};
 const state={actor:{role:'super-admin',active:true},db} as unknown as State;
 const response=await handleBrokerRetentionDryRun(new Request('https://example.invalid/api/crm/broker-retention/dry-run?office=noida'),async()=>state);
 assert.equal(response.status,200);assert.equal(reads,2);
 const text=await response.text(),report=JSON.parse(text);
 assert.equal(report.offices.noida.total,1);assert.equal(report.offices.ahmedabad.total,0);
 assert.equal(report.total.conditionallyEligible,1);
 for(const forbidden of ['brokerId','office-noida','email','phone','name','draft'])assert.equal(text.includes(forbidden),false);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
});
