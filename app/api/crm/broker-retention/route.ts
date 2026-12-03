import {authorizedBrokerCron,productionAutoDeletionPolicy,runBrokerAutoDeletion} from '../../../../lib/brokers/auto-deletion';
import {brokerDatabase} from '../../../../lib/brokers/runtime';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};

export async function GET(request:Request):Promise<Response>{
 if(!authorizedBrokerCron(request,process.env.CRON_SECRET))
  return Response.json({error:'Unauthorized'},{status:401,headers});
 const policy=productionAutoDeletionPolicy(process.env);
 if(!policy)return Response.json({status:'disabled'},{status:503,headers});
 try{
  const result=await runBrokerAutoDeletion(await brokerDatabase(),policy);
  return Response.json({status:'processed',...result},{headers});
 }catch{
  return Response.json({status:'unavailable'},{status:503,headers});
 }
}
