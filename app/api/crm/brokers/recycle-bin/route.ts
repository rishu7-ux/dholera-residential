import {isSuperAdmin} from '../../../../../lib/crm/access';
import {brokerContext,privateHeaders as headers,sameOrigin} from '../../../../../lib/brokers/runtime';
import {BrokerRecycleError,restoreBroker,permanentlyDeleteRecycledBroker} from '../../../../../lib/brokers/recycle-bin';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request){
 try{
  const state=await brokerContext(request);if(!state)return Response.json({error:'Authentication required'},{status:401,headers});
  if(state.actor.active===false||!isSuperAdmin(state.actor))return Response.json({error:'Super Admin access required'},{status:403,headers});
  const page=Math.max(1,Math.min(10000,Number(new URL(request.url).searchParams.get('page'))||1));
  const filter={deletedAt:{$type:'date'}};
  const [docs,total]=await Promise.all([
   state.db.collection('crm-brokers').find(filter,{projection:{name:1,agencyName:1,email:1,phone:1,status:1,brokerId:1,office:1,team:1,assignedSalesperson:1,owner:1,invitedBy:1,deletedAt:1,deletedBy:1,deletedReason:1,revision:1},sort:{deletedAt:-1,_id:-1},skip:(page-1)*20,limit:20}).toArray(),
   state.db.collection('crm-brokers').countDocuments(filter),
  ]);
  return Response.json({docs,total,page},{headers});
 }catch{return Response.json({error:'Recycle Bin unavailable'},{status:503,headers});}
}
export async function POST(request:Request){
 if(!sameOrigin(request))return Response.json({error:'Same-origin required'},{status:403,headers});
 try{
  const state=await brokerContext(request);if(!state)return Response.json({error:'Authentication required'},{status:401,headers});
  if(state.actor.active===false||!isSuperAdmin(state.actor))return Response.json({error:'Super Admin access required'},{status:403,headers});
  const raw=await request.text();if(raw.length>1200)return Response.json({error:'Invalid request'},{status:400,headers});
  const body=JSON.parse(raw);if(!['restore','permanent-delete'].includes(body?.action)||typeof body.id!=='string')return Response.json({error:'Invalid request'},{status:400,headers});
  if(body.action==='permanent-delete')return Response.json(await permanentlyDeleteRecycledBroker(state,body.id,body),{headers});
  return Response.json(await restoreBroker(state,body.id,body.revision),{headers});
 }catch(error){if(error instanceof BrokerRecycleError)return Response.json({error:error.message},{status:409,headers});return Response.json({error:'Broker action unavailable'},{status:503,headers});}
}
