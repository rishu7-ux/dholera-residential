import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {dispatchOneCrmEmailJob} from '../../lib/crm/email-notification-worker';

test('queued reminder for a withdrawn lead is blocked before SMTP', async () => {
 const now=new Date('2026-12-15T12:00:00Z'), dueAt=new Date('2026-12-15T18:00:00Z');
 const job={_id:'synthetic',kind:'reminder',lead:'lead',salesperson:'person',dueAt,createdAt:now};
 let blockedCode='',sent=false;
 const db={collection(name:string){
  if(name==='crm-assignment-notifications') return {findOneAndUpdate:async()=>job,updateOne:async(_filter:unknown,update:{$set:{failureCode:string}})=>{blockedCode=update.$set.failureCode;}};
  if(name==='central-leads') return {findOne:async()=>({assignedSalesperson:'person',contactSuppression:{phone:'suppressed'},nextFollowUpAt:dueAt,status:'new',office:null,team:null})};
  if(name==='users') return {findOne:async()=>({role:'salesperson',active:true,salespersonType:'individual',office:null,team:null,email:'synthetic@example.invalid'})};
  throw new Error('Unexpected collection: '+name);
 }};
 const result=await dispatchOneCrmEmailJob(db as never,{dashboardURL:'https://example.invalid/',now,send:async()=>{sent=true}});
 assert.equal(result,'blocked'); assert.equal(blockedCode,'contact-suppressed'); assert.equal(sent,false);
});
