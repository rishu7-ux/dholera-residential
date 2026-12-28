import {randomUUID} from 'node:crypto';
import type mongoose from 'mongoose';
type Db=NonNullable<typeof mongoose.connection.db>;
import type {InternalMetaLead} from './meta-lead-input';

type Notice={leadId:string;pageId:string;formId?:string;providerCreatedAt?:Date};
type Job={_id:string;leadId:string;pageId:string;formId?:string;providerCreatedAt?:Date;state:'queued'|'processing'|'done'|'failed';attempts:number;nextAttemptAt:Date;leaseUntil?:Date;lease?:string;createdAt:Date;updatedAt:Date;resultId?:string;duplicate?:boolean;lastError?:string};
const queue=(db:Db)=>db.collection<Job>('crm-meta-webhook-inbox');
export function metaNotices(value:unknown,page:string):Notice[]{
 const p=value as {object?:unknown;entry?:{id?:unknown;changes?:{field?:unknown;value?:{leadgen_id?:unknown;page_id?:unknown}}[]}[]};
 if(!page||p?.object!=='page'||!Array.isArray(p.entry)||p.entry.length>20)throw Error('Invalid notification');
 const result:Notice[]=[];
 for(const entry of p.entry){if(entry.id!==page||!Array.isArray(entry.changes))throw Error('Page denied');for(const change of entry.changes){if(change.field!=='leadgen')continue;const event=change.value;if(event?.page_id!==page||typeof event.leadgen_id!=='string'||!/^\d{1,40}$/.test(event.leadgen_id))throw Error('Invalid lead notification');result.push({pageId:page,leadId:event.leadgen_id});if(result.length>20)throw Error('Batch too large')}}
 return result;
}
/** Only non-PII identifiers are persisted. ACK only after all writes complete. */
export async function enqueueMetaNotices(db:Db,notices:Notice[],now=new Date()){
 for(const event of notices){const id=`${event.pageId}:${event.leadId}`;try{await queue(db).updateOne({_id:id},{$setOnInsert:{...event,state:'queued',attempts:0,nextAttemptAt:now,createdAt:now,updatedAt:now}},{upsert:true,writeConcern:{w:'majority'}})}catch(error){if((error as {code?:number}).code!==11000)throw error}}
 return notices.length;
}
/** Expired leases are reclaimable; a stale worker cannot complete a newer lease. */
export async function processMetaInbox(db:Db,retrieve:(id:string,page:string,job?:Readonly<Job>)=>Promise<InternalMetaLead>,ingest:(lead:InternalMetaLead)=>Promise<{id:string;duplicate:boolean}>,limit=10,onlyJobs?:readonly string[],isPermanentRejection?:(error:unknown)=>boolean){
 const result={processed:0,completed:0,retried:0,failed:0};
 for(let i=0;i<Math.min(20,Math.max(0,limit));i++){
  const now=new Date(),lease=randomUUID();
  const job=await queue(db).findOneAndUpdate({...onlyJobs?{_id:{$in:[...onlyJobs]}}:{},$or:[{state:'queued',nextAttemptAt:{$lte:now}},{state:'processing',leaseUntil:{$lte:now}}]},{$set:{state:'processing',lease,leaseUntil:new Date(now.getTime()+120000),updatedAt:now},$inc:{attempts:1}},{sort:{nextAttemptAt:1,_id:1},returnDocument:'after'});
  if(!job)break;result.processed++;
  try{const lead=await retrieve(job.leadId,job.pageId,job),saved=await ingest(lead);const changed=await queue(db).updateOne({_id:job._id,lease,state:'processing'},{$set:{state:'done',resultId:saved.id,duplicate:saved.duplicate,updatedAt:new Date()},$unset:{lease:'',leaseUntil:'',lastError:''}});if(changed.modifiedCount)result.completed++}
  catch(error){const rejected=isPermanentRejection?.(error)===true,failed=rejected||job.attempts>=8;const changed=await queue(db).updateOne({_id:job._id,lease,state:'processing'},{$set:{state:failed?'failed':'queued',lastError:rejected?'approved-policy-rejected':'retrieval-or-ingestion-failed',nextAttemptAt:new Date(Date.now()+Math.min(3600000,30000*2**Math.min(job.attempts,7))),updatedAt:new Date()},$unset:{lease:'',leaseUntil:''}});if(changed.modifiedCount){if(failed)result.failed++;else result.retried++}}
 }
 return result;
}
export async function retryFailedMetaJob(db:Db,id:string){if(!/^\d{1,40}:\d{1,40}$/.test(id))return false;return (await queue(db).updateOne({_id:id,state:'failed'},{$set:{state:'queued',attempts:0,nextAttemptAt:new Date(),updatedAt:new Date()},$unset:{lastError:''}})).modifiedCount===1}
