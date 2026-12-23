import {createHash,randomUUID} from 'node:crypto';
import {resolveNoidaStagingMongoUri} from '../noida-staging-runtime';
import {validMetaSignature} from './meta-webhook';
type Environment=Record<string,string|undefined>;
export function metaTestReceiptEnabled(env:Environment):boolean{
 if(env.META_WEBHOOK_RECEIPT_ONLY!=='1')return false;
 if(env.VERCEL_ENV!=='preview'||env.META_TEST_ONLY!=='1'||env.META_EXTERNAL_ENABLED!=='0'||env.CRM_EMAIL_NOTIFICATIONS_ENABLED!=='0'||(env.META_TEST_LEAD_IDS||'').trim())throw Error('Receipt-only TEST isolation required');
 resolveNoidaStagingMongoUri(env);
 return true;
}
/** Observe signed dashboard samples. Never queue, retrieve, or persist lead data. */
export function acknowledgeMetaTestReceipt(raw:Buffer,signature:string|null,env:Environment,log:(message:string)=>void=console.info):Response{
 if(!metaTestReceiptEnabled(env))throw Error('Receipt mode disabled');
 const headers={'Cache-Control':'no-store'};
 if(raw.length>262144)return new Response('Notification too large',{status:413,headers});
 if(!validMetaSignature(raw,signature,env.META_APP_SECRET||''))return new Response('Signature denied',{status:403,headers});
 let payload:{object?:string;entry?:{changes?:{field?:string}[]}[]};
 try{payload=JSON.parse(raw.toString())}catch{return new Response('Invalid notification',{status:400,headers})}
 if(payload?.object!=='page'||!Array.isArray(payload.entry)||payload.entry.length>20||payload.entry.some(entry=>!Array.isArray(entry.changes)||entry.changes.length>100))return new Response('Invalid Page notification',{status:400,headers});
 const leadgenEvents=payload.entry.reduce((sum,entry)=>sum+entry.changes!.filter(change=>change?.field==='leadgen').length,0);
 if(!leadgenEvents)return new Response('No leadgen sample',{status:400,headers});
 const receiptId=randomUUID();
 log('OMANA_META_TEST_RECEIPT '+JSON.stringify({receiptId,at:new Date().toISOString(),signatureValid:true,mode:'receipt-only-no-ingestion',bodySha256:createHash('sha256').update(raw).digest('hex'),bytes:raw.length,leadgenEvents}));
 return new Response('EVENT_RECEIVED',{status:200,headers:{...headers,'X-Omana-Meta-Receipt':receiptId}});
}
