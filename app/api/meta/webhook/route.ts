import {timingSafeEqual} from 'node:crypto';
import {validMetaSignature,retrieveMetaLead} from '../../../../lib/crm/meta-webhook';
import {ingestVerifiedMetaLead} from '../../../../lib/crm/meta-internal';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(status:number,message:string)=>new Response(message,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){
 if(process.env.META_EXTERNAL_ENABLED!=='1')return reply(503,'Meta integration disabled');
 const q=new URL(request.url).searchParams,a=Buffer.from(q.get('hub.verify_token')||''),b=Buffer.from(process.env.META_WEBHOOK_VERIFY_TOKEN||'');
 if(q.get('hub.mode')!=='subscribe'||!b.length||a.length!==b.length||!timingSafeEqual(a,b))return reply(403,'Verification denied');
 return reply(200,q.get('hub.challenge')||'');
}
export async function POST(request:Request){
 if(process.env.META_EXTERNAL_ENABLED!=='1')return reply(503,'Meta integration disabled');
 try{
  const reader=request.body?.getReader();if(!reader)return reply(400,'Invalid notification');
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();return reply(413,'Notification too large')}chunks.push(value)}
  const raw=Buffer.concat(chunks);
  if(!validMetaSignature(raw,request.headers.get('x-hub-signature-256'),process.env.META_APP_SECRET||''))return reply(403,'Signature denied');
  const payload=JSON.parse(raw.toString()) as {object:string;entry:{id:string;changes:{field:string;value:{leadgen_id:string;page_id:string}}[]}[]};
  if(payload.object!=='page'||!Array.isArray(payload.entry)||payload.entry.length>20)return reply(400,'Invalid notification');
  const events=payload.entry.flatMap(e=>{if(e.id!==process.env.META_PAGE_ID)throw Error('Page denied');return e.changes.filter(c=>c.field==='leadgen').map(c=>c.value)});
  if(events.length>20)return reply(413,'Notification batch too large');
  for(const event of events){const lead=await retrieveMetaLead(event.leadgen_id,event.page_id,process.env);await ingestVerifiedMetaLead(lead)}
  return reply(200,'EVENT_RECEIVED');
 }catch{return reply(503,'Notification not processed; retry required')}
}
