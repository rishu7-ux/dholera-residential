import {changeLeadRecycleState,permanentlyDeleteRecycledLead,LeadRecycleError} from '../../../../lib/crm/recycle-bin';
import {getPayload} from 'payload';
import config from '../../../../payload.config';
import {isSuperAdmin} from '../../../../lib/crm/access';
export const runtime='nodejs';export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f\d]{24}$/i.test(id);
async function context(request:Request){const payload=await getPayload({config});const {user}=await payload.auth({headers:request.headers});if(!user)return {status:401} as const;if(user.active===false||!isSuperAdmin(user))return {status:403} as const;const connection=payload.db.connection;if(!connection?.db)return {status:503} as const;return {status:200 as const,user,db:connection.db,client:connection.getClient(),objectId:(id:string)=>new connection.base.Types.ObjectId(id)};}
export async function GET(request:Request){try{const state=await context(request);if(state.status!==200)return Response.json({error:'Access denied'},{status:state.status,headers});const tab=new URL(request.url).searchParams.get('tab');if(tab!=='leads'&&tab!=='brokers')return Response.json({error:'Invalid tab'},{status:400,headers});const page=Math.max(1,Math.min(10000,Number(new URL(request.url).searchParams.get('page'))||1));const collection=tab==='leads'?'central-leads':'crm-brokers',filter={deletedAt:{$type:'date'}};const [docs,total]=await Promise.all([state.db.collection(collection).find(filter,{projection:tab==='leads'?{name:1,phone:1,email:1,source:1,status:1,office:1,team:1,assignedSalesperson:1,broker:1,deletedAt:1,deletedReason:1,updatedAt:1}:{name:1,agencyName:1,status:1,brokerId:1,office:1,team:1,assignedSalesperson:1,deletedAt:1,deletedReason:1,revision:1},sort:{deletedAt:-1,_id:-1},skip:(page-1)*20,limit:20}).toArray(),state.db.collection(collection).countDocuments(filter)]);return Response.json({docs,total,page},{headers});}catch{return Response.json({error:'Recycle Bin unavailable'},{status:503,headers});}}
export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return Response.json({error:'Same-origin required'},{status:403,headers});
 try{
  const state=await context(request);if(state.status!==200)return Response.json({error:'Access denied'},{status:state.status,headers});
  const raw=await request.text();if(raw.length>1000)return Response.json({error:'Invalid request'},{status:400,headers});
  const body=JSON.parse(raw);if(body?.tab!=='leads'||!validId(body.id)||!['delete','restore','permanent-delete'].includes(body.action)||body.action==='delete'&&typeof body.reason!=='string')return Response.json({error:'Invalid request'},{status:400,headers});
  if(body.action==='permanent-delete'){
   if(typeof body.confirmation!=='string'||typeof body.reason!=='string'||typeof body.deletedAt!=='string'||typeof body.updatedAt!=='string')return Response.json({error:'Invalid request'},{status:400,headers});
   return Response.json(await permanentlyDeleteRecycledLead({...state,actor:state.user},body.id,body),{headers});
  }
  return Response.json(await changeLeadRecycleState({...state,actor:state.user},body.id,body.action,body.reason),{headers});
 }catch(error){if(error instanceof LeadRecycleError)return Response.json({error:error.message},{status:409,headers});return Response.json({error:'Lead action unavailable'},{status:503,headers});}
}
