import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);const target=new URL(uri);assert.equal(target.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(target.pathname,'/omana-phase5-crm-stage-20261017a');
const {getPayload}=await import('payload');const {default:config}=await import('../../payload.config');const payload=await getPayload({config});const conn=payload.db.connection;const db=conn?.db;assert.ok(conn);assert.ok(db);assert.equal(db.databaseName,'omana-phase5-crm-stage-20261017a');
const objectId=(value?:string)=>new conn.base.Types.ObjectId(value);const {POST,GET}=await import('../../app/api/crm/contact-suppression/route');
const marker='suppression-roles-'+randomUUID(),password=randomBytes(32).toString('base64url');const users:string[]=[],leads:ReturnType<typeof objectId>[]=[],offices:ReturnType<typeof objectId>[]=[],teams:ReturnType<typeof objectId>[]=[];
const endpoint='https://test.invalid/api/crm/contact-suppression';
const call=(token:string|undefined,leadId:string)=>POST(new Request(endpoint,{method:'POST',headers:{origin:'https://test.invalid','content-type':'application/json',...(token?{authorization:`JWT ${token}`}:{})},body:JSON.stringify({leadId,kind:'objection',channels:['phone']})}));
try {
 const admin=await payload.create({collection:'users',overrideAccess:true,data:{email:marker+'-admin@example.invalid',password,name:marker,role:'super-admin',active:true}});users.push(String(admin.id));
 const adminLogin=await payload.login({collection:'users',data:{email:admin.email,password}});const officeActors:{leader:string;seller:string;other:string;lead:string}[]=[];
 for(const officeName of ['noida','ahmedabad']){
  const office=objectId(),team=objectId();offices.push(office);teams.push(team);
  await db.collection('crm-offices').insertOne({_id:office,name:marker+'-'+officeName,code:marker+'-'+officeName,active:true});
  const leader=await payload.create({collection:'users',overrideAccess:true,data:{email:marker+'-'+officeName+'-leader@example.invalid',password,name:marker,role:'team-leader',office:String(office),team:String(team),active:true}});users.push(String(leader.id));
  const seller=await payload.create({collection:'users',overrideAccess:true,data:{email:marker+'-'+officeName+'-seller@example.invalid',password,name:marker,role:'salesperson',office:String(office),team:String(team),active:true}});users.push(String(seller.id));
  const other=await payload.create({collection:'users',overrideAccess:true,data:{email:marker+'-'+officeName+'-other@example.invalid',password,name:marker,role:'salesperson',office:String(office),team:String(team),active:true}});users.push(String(other.id));
  await db.collection('crm-teams').insertOne({_id:team,name:marker,office,teamLeader:objectId(String(leader.id)),salespeople:[objectId(String(seller.id)),objectId(String(other.id))],active:true});
  const lead=objectId();leads.push(lead);await db.collection('central-leads').insertOne({_id:lead,name:marker,phone:'9999999999',website:'omana-projects',leadType:'manual',source:marker,consent:true,idempotencyKey:marker+'-'+officeName,office,team,assignedSalesperson:objectId(String(seller.id)),status:'new',nextFollowUpAt:new Date('2099-01-01'),createdAt:new Date(),updatedAt:new Date()});
  const login=async(email:string)=>{const result=await payload.login({collection:'users',data:{email,password}});assert.ok(result.token);return result.token};
  officeActors.push({leader:await login(leader.email),seller:await login(seller.email),other:await login(other.email),lead:String(lead)});
 }
 for(let i=0;i<2;i++){
  const own=officeActors[i],foreign=officeActors[1-i];
  assert.equal((await call(own.other,own.lead)).status,404);
  assert.equal((await call(own.leader,foreign.lead)).status,404);
  assert.equal((await call(own.seller,foreign.lead)).status,404);
  assert.equal((await call(own.seller,own.lead)).status,200);
  assert.equal((await call(own.leader,own.lead)).status,200);
  const response=await GET(new Request(endpoint+'?leadId='+own.lead,{headers:{authorization:`JWT ${adminLogin.token}`}}));assert.equal(response.status,200);
 }
 // Intercept only the audit insert within this process: the actual MongoDB transaction must abort its lead update.
 const rollbackId=objectId();leads.push(rollbackId);await db.collection('central-leads').insertOne({_id:rollbackId,name:marker,phone:'9999999999',website:'omana-projects',leadType:'manual',source:marker,consent:true,idempotencyKey:marker+'-rollback',status:'new',nextFollowUpAt:new Date('2099-01-01'),createdAt:new Date(),updatedAt:new Date()});
 const original=Reflect.get(db,'collection');Reflect.set(db,'collection',function(...args:unknown[]){const collection=Reflect.apply(original,db,args);return args[0]==='crm-activities'?new Proxy(collection,{get(t,p,r){if(p==='insertOne')return async()=>{throw Error('synthetic audit failure')};return Reflect.get(t,p,r)}}):collection});
 try{assert.equal((await call(adminLogin.token,String(rollbackId))).status,503)}finally{Reflect.set(db,'collection',original)}
 const after=await db.collection('central-leads').findOne({_id:rollbackId});assert.equal(after?.contactSuppression,undefined);assert.ok(after?.nextFollowUpAt);assert.equal(await db.collection('crm-activities').countDocuments({lead:rollbackId}),0);
 console.log('PASS isolated TEST: Noida/Ahmedabad owner, team-leader and cross-office restrictions; transactional audit failure rollback');
} finally {
 await db.collection('crm-activities').deleteMany({lead:{$in:leads}});await db.collection('central-leads').deleteMany({_id:{$in:leads},source:marker});
 await db.collection('users').deleteMany({_id:{$in:users.map(id=>objectId(id))},email:{$regex:'^'+marker}});await db.collection('crm-teams').deleteMany({_id:{$in:teams},name:marker});await db.collection('crm-offices').deleteMany({_id:{$in:offices},name:{$regex:'^'+marker}});await conn.close();
}
