import {createHash,timingSafeEqual} from 'node:crypto';
import mongoose from 'mongoose';
import {getPayload} from 'payload';
import config from '../../../../payload.config';
import connectDB from '../../../../lib/mongodb';
import {isSuperAdmin} from '../../../../lib/crm/access';
import {processMetaInbox,retryFailedMetaJob} from '../../../../lib/crm/meta-inbox';
import {retrieveMetaLead} from '../../../../lib/crm/meta-webhook';
import {ingestVerifiedMetaLead} from '../../../../lib/crm/meta-internal';
import {metaQueueWorkerEnabled} from '../../../../lib/crm/meta-worker-gate';
import {dynamicMetaAdmissionStart,retrieveDynamicMetaLead} from '../../../../lib/crm/meta-dynamic-flow';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=300;
const headers={'Cache-Control':'private, no-store'};
function authorized(request:Request){const secret=process.env.CRON_SECRET;if(!secret||secret.length<32)return false;return timingSafeEqual(createHash('sha256').update(request.headers.get('authorization')||'').digest(),createHash('sha256').update('Bearer '+secret).digest())}
export async function GET(request:Request){
 if(!authorized(request))return Response.json({error:'Unauthorized'},{status:401,headers});
 if(!metaQueueWorkerEnabled(process.env))return Response.json({status:'disabled'},{status:503,headers});
 try{await connectDB();const db=mongoose.connection.db;if(!db)throw Error();if(process.env.META_DYNAMIC_FORMS_ENABLED==='1'&&dynamicMetaAdmissionStart(process.env)===null)throw Error();return Response.json(await processMetaInbox(db,(id,page,job)=>{
  if(process.env.META_DYNAMIC_FORMS_ENABLED==='1'&&job?.formId){
   if(!job.providerCreatedAt)throw Error('Dynamic Meta event metadata missing');
   return retrieveDynamicMetaLead(id,page,job.formId,job.providerCreatedAt,db,process.env);
  }
  return retrieveMetaLead(id,page,process.env);
 },ingestVerifiedMetaLead),{headers})}catch{return Response.json({error:'Worker unavailable; queued records retained'},{status:503,headers})}
}
/** Explicit owner recovery of exhausted jobs; no PII or provider error is returned. */
export async function POST(request:Request){
 if(!metaQueueWorkerEnabled(process.env))return Response.json({error:'Meta integration disabled'},{status:503,headers});
 if(request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'Forbidden'},{status:403,headers});
 const payload=await getPayload({config}),{user}=await payload.auth({headers:request.headers});
 if(!user||user.active===false||!isSuperAdmin(user))return Response.json({error:'Super Admin required'},{status:403,headers});
 try{const raw=await request.text();if(raw.length>256)throw Error();const {id}=JSON.parse(raw);if(typeof id!=='string')throw Error();await connectDB();const db=mongoose.connection.db;if(!db)throw Error();return Response.json({requeued:await retryFailedMetaJob(db,id)},{headers})}catch{return Response.json({error:'Invalid recovery request'},{status:400,headers})}
}
