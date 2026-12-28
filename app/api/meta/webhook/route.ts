import {metaTestReceiptEnabled,acknowledgeMetaTestReceipt} from '../../../../lib/crm/meta-test-receipt';
import {admitMetaTestLead} from '../../../../lib/crm/meta-test-scope';
import {timingSafeEqual} from 'node:crypto';
import {retrieveMetaLead,validMetaSignature} from '../../../../lib/crm/meta-webhook';
import {metaNotices,enqueueMetaNotices,processMetaInbox} from '../../../../lib/crm/meta-inbox';
import {ingestVerifiedMetaLead} from '../../../../lib/crm/meta-internal';
import {dynamicMetaAdmissionStart,dynamicMetaNotices,reviewDynamicNotice,retrieveDynamicMetaLead} from '../../../../lib/crm/meta-dynamic-flow';
import connectDB from '../../../../lib/mongodb';
import mongoose from 'mongoose';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=300;
const reply=(status:number,message:string)=>new Response(message,{status,headers:{'Cache-Control':'no-store'}});
const permanentPolicyRejection=(error:unknown)=>error instanceof Error&&[
 'Affirmative Meta contact consent missing','Required Meta answer missing','Unapproved Meta answer value','Meta answer data invalid',
].includes(error.message);
export async function GET(request:Request){
 if(process.env.META_EXTERNAL_ENABLED!=='1'&&!(process.env.VERCEL_ENV==='preview'&&process.env.META_WEBHOOK_VERIFICATION_ENABLED==='1'))return reply(503,'Meta integration disabled');
 const q=new URL(request.url).searchParams,a=Buffer.from(q.get('hub.verify_token')||''),b=Buffer.from(process.env.META_WEBHOOK_VERIFY_TOKEN||'');
 if(q.get('hub.mode')!=='subscribe'||!b.length||a.length!==b.length||!timingSafeEqual(a,b))return reply(403,'Verification denied');
 return reply(200,q.get('hub.challenge')||'');
}
export async function POST(request:Request){
 let receiptOnly=false;try{receiptOnly=metaTestReceiptEnabled(process.env)}catch{return reply(503,'TEST receiver isolation unavailable')}
 if(process.env.META_EXTERNAL_ENABLED!=='1'&&!receiptOnly)return reply(503,'Meta integration disabled');
 try{
  const reader=request.body?.getReader();if(!reader)return reply(400,'Invalid notification');
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();return reply(413,'Notification too large')}chunks.push(value)}
  const raw=Buffer.concat(chunks);
  if(receiptOnly)return acknowledgeMetaTestReceipt(raw,request.headers.get('x-hub-signature-256'),process.env);
  if(!validMetaSignature(raw,request.headers.get('x-hub-signature-256'),process.env.META_APP_SECRET||''))return reply(403,'Signature denied');
  if(process.env.META_DYNAMIC_FORMS_ENABLED==='1'){
   if(dynamicMetaAdmissionStart(process.env)===null)return reply(503,'Dynamic Meta ingestion disabled');
   let notices;try{notices=dynamicMetaNotices(JSON.parse(raw.toString()),process.env.META_PAGE_ID||'')}catch{return reply(400,'Invalid notification')}
   if(!notices.length)return reply(200,'EVENT_RECEIVED');
   await connectDB();const db=mongoose.connection.db;if(!db)throw Error('Database unavailable');
   const accepted=[];for(const notice of notices)if(await reviewDynamicNotice(db,notice,process.env))accepted.push(notice);
   if(!accepted.length)return reply(200,'EVENT_RECEIVED');
   await enqueueMetaNotices(db,accepted);
   if(process.env.VERCEL_ENV==='preview'){
    const ids=[...new Set(accepted.map(event=>`${event.pageId}:${event.leadId}`))];
    await processMetaInbox(db,(id,page,job)=>{
      if(!job?.formId||!job.providerCreatedAt)throw Error('Dynamic Meta event metadata missing');
      return retrieveDynamicMetaLead(id,page,job.formId,job.providerCreatedAt,db,process.env);
    },ingestVerifiedMetaLead,ids.length,ids,permanentPolicyRejection);
    const settled=await db.collection<{_id:string;state:string}>('crm-meta-webhook-inbox').countDocuments({_id:{$in:ids},state:{$in:['done','failed']}});
    if(settled!==ids.length)return reply(503,'TEST processing pending; retry required');
   }
   return reply(200,'EVENT_RECEIVED');
  }
  let events;try{events=metaNotices(JSON.parse(raw.toString()),process.env.META_PAGE_ID||'')}catch{return reply(400,'Invalid notification')}
  const permitted=[];for(const event of events)if(await admitMetaTestLead(event.leadId,process.env))permitted.push(event);
  events=permitted;
  if(!events.length)return reply(200,'EVENT_RECEIVED');
  await connectDB();const db=mongoose.connection.db;if(!db)throw Error('Database unavailable');
  await enqueueMetaNotices(db,events);
  if(process.env.VERCEL_ENV==='preview'&&process.env.META_TEST_DYNAMIC_ADMISSION==='1'){
   const ids=[...new Set(events.map(event=>`${event.pageId}:${event.leadId}`))];
   await processMetaInbox(db,(id,page)=>retrieveMetaLead(id,page,process.env),ingestVerifiedMetaLead,ids.length,ids);
   const completed=await db.collection<{_id:string;state:string}>('crm-meta-webhook-inbox').countDocuments({_id:{$in:ids},state:'done'});
   if(completed!==ids.length)return reply(503,'TEST processing pending; retry required');
  }
  return reply(200,'EVENT_RECEIVED');
 }catch{return reply(503,'Notification not processed; retry required')}
}
