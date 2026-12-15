import mongoose from 'mongoose';
import {brokerDatabaseIdentityMode} from '../brokers/deployment-policy';
import {createMetaHmacChallenge} from './meta-hmac-challenge';
type Environment=Record<string,string|undefined>;
type Probe=(uri:string)=>Promise<{database:string;authenticated:boolean}>;
async function readOnlyProbe(uri:string){
 const conn=mongoose.createConnection(uri,{serverSelectionTimeoutMS:5000,connectTimeoutMS:5000,maxPoolSize:1});
 try{await conn.asPromise();const db=conn.db;if(!db)throw Error('Connection unavailable');const result=await db.admin().command({connectionStatus:1,showPrivileges:false});const users=result.authInfo?.authenticatedUsers;return {database:db.databaseName,authenticated:Array.isArray(users)&&users.length>0};}finally{await conn.close().catch(()=>{});}
}
/** Reuses the staged-only HMAC authorization; returns no connection details or credentials. */
export function createMetaStagedDatabaseCheck(env:Environment,probe:Probe=readOnlyProbe,clock=()=>Date.now()){
 const challenge=createMetaHmacChallenge(env,clock);
 return async(request:Request)=>{
  const checked=await challenge(request);if(checked.status!==200)return checked;
  const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
  if(brokerDatabaseIdentityMode(env)!=='production'||!env.MONGODB_URI)return Response.json({ok:false},{status:503,headers});
  try{const r=await probe(env.MONGODB_URI);if(r.database!=='test'||!r.authenticated)return Response.json({ok:false},{status:503,headers});return Response.json({ok:true,databaseIdentity:'verified',deploymentId:env.VERCEL_DEPLOYMENT_ID},{headers});}catch{return Response.json({ok:false},{status:503,headers});}
 };
}
