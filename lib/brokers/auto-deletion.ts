import {timingSafeEqual} from 'node:crypto';
import {brokerDeploymentMode} from './deployment-policy';
import {BrokerDeletionBlocked,createBrokerDeletionOperation} from './deletion';
import {brokerRetentionPolicySchema,type BrokerRetentionPolicy} from './retention';
import type {brokerDatabase} from './runtime';

type Environment=Record<string,string|undefined>;
type DatabaseState=Awaited<ReturnType<typeof brokerDatabase>>;
const fortyEightHours=2*24*60*60*1000;

export function authorizedBrokerCron(request:Request,secret:string|undefined){
 const supplied=request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
 return Boolean(secret&&secret.length>=32&&supplied&&Buffer.byteLength(secret)===Buffer.byteLength(supplied)&&timingSafeEqual(Buffer.from(secret),Buffer.from(supplied)));
}

/** An approved policy must explicitly replace the older 30/180-day clocks.
 * The Production route remains disabled without both this policy and opt-in. */
export function fortyEightHourPolicy(policy:unknown,now=Date.now()):policy is BrokerRetentionPolicy{
 const parsed=brokerRetentionPolicySchema.safeParse(policy);
 return parsed.success&&Date.parse(parsed.data.approvedAt)<=now&&
  ['expired-invitation','draft','terminated'].every(category=>parsed.data.rules[category as keyof BrokerRetentionPolicy['rules']]===2);
}

export function productionAutoDeletionPolicy(env:Environment):BrokerRetentionPolicy|null{
 if(env.BROKER_AUTO_DELETE_ENABLED!=='1'||brokerDeploymentMode(env)!=='production'||!env.BROKER_AUTO_DELETE_POLICY_JSON)return null;
 try{const policy:unknown=JSON.parse(env.BROKER_AUTO_DELETE_POLICY_JSON);return fortyEightHourPolicy(policy)?policy:null}catch{return null;}
}

/** A bounded pass; the next hourly run continues where this one stopped.
 * Every candidate is rechecked inside the existing deletion transaction. */
export async function runBrokerAutoDeletion(state:DatabaseState,policy:BrokerRetentionPolicy,now=new Date(),limit=25){
 if(!fortyEightHourPolicy(policy,now.getTime())||!Number.isInteger(limit)||limit<1||limit>100)throw Error('Approved 48-hour retention policy required');
 const cutoff=new Date(now.getTime()-fortyEightHours);
 const candidates=state.db.collection('crm-brokers').find({legalHold:false,$or:[
  {status:'invited',invitationExpiresAt:{$lte:cutoff}},
  {status:'in-progress',updatedAt:{$lte:cutoff}},
  {status:'registered',relationshipTerminatedAt:{$lte:cutoff}},
 ]},{projection:{_id:1,revision:1},sort:{_id:1},batchSize:25});
 const remove=createBrokerDeletionOperation(()=>policy,true);
 let examined=0,deleted=0,skipped=0,completeScan=true;
 const deadline=Date.now()+40_000;
 for await(const broker of candidates){
  if(deleted>=limit||Date.now()>=deadline){completeScan=false;break;}
  examined++;
  try{await remove(state,String(broker._id),broker.revision);deleted++;}
  catch(error){if(error instanceof BrokerDeletionBlocked){skipped++;continue;}throw error;}
 }
 return {examined,deleted,skipped,completeScan};
}
