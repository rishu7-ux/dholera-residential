import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {resolveNoidaStagingMongoUri} from '../../lib/noida-staging-runtime';
const uri=resolveNoidaStagingMongoUri(process.env);assert.ok(uri);const url=new URL(uri);assert.equal(url.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(url.pathname,'/omana-phase5-crm-stage-20261017a');
const {getPayload}=await import('payload');const {default:config}=await import('../../payload.config');const payload=await getPayload({config});const conn=payload.db.connection;const db=conn?.db;assert.ok(conn&&db);assert.equal(db.databaseName,'omana-phase5-crm-stage-20261017a');
const objectId=(id?:string)=>new conn.base.Types.ObjectId(id);const {teamLeaderOwnBrokerAssignment}=await import('../../lib/brokers/runtime');const {createInvitation}=await import('../../lib/brokers/invitations');const {requestOtp,verifyOtp,registrationSession,saveDraft}=await import('../../lib/brokers/registration');const {editAndResendInvitation}=await import('../../lib/brokers/edit-invitation');const {GET,POST}=await import('../../app/api/crm/brokers/route');
const marker='tl-own-'+randomUUID(),password=randomBytes(32).toString('base64url'),users:string[]=[],offices:ReturnType<typeof objectId>[]=[],teams:ReturnType<typeof objectId>[]=[],brokers:ReturnType<typeof objectId>[]=[],leaderChecks:{token:string;id:string}[]=[];const messages:{to:string;kind:string;value?:string}[]=[];const mail=async(m:{to:string;kind:string;value?:string})=>{messages.push(m);return 'sent' as const};
try{
 const admin=await payload.create({collection:'users',overrideAccess:true,data:{email:marker+'-admin@example.invalid',password,name:marker,role:'super-admin',active:true}});users.push(String(admin.id));
 for(const officeName of ['noida','ahmedabad']){
  const office=objectId(),team=objectId();offices.push(office);teams.push(team);const suffix=randomBytes(5).toString('hex');
  await db.collection('crm-offices').insertOne({_id:office,name:marker+'-'+officeName,code:'synthetic-'+officeName+'-'+suffix,active:true});
  const leader=await payload.create({collection:'users',overrideAccess:true,data:{email:marker+'-'+officeName+'-leader@example.invalid',password,name:marker,role:'team-leader',office:String(office),team:String(team),active:true}});users.push(String(leader.id));
  const seller=await payload.create({collection:'users',overrideAccess:true,data:{email:marker+'-'+officeName+'-seller@example.invalid',password,name:marker,role:'salesperson',office:String(office),team:String(team),active:true}});users.push(String(seller.id));
  await db.collection('crm-teams').insertOne({_id:team,name:marker,office,teamLeader:objectId(String(leader.id)),salespeople:[objectId(String(seller.id))],active:true});
  const leaderLogin=await payload.login({collection:'users',data:{email:leader.email,password}}),sellerLogin=await payload.login({collection:'users',data:{email:seller.email,password}});assert.ok(leaderLogin.user&&leaderLogin.token&&sellerLogin.token);
  const state={payload,db,client:conn.getClient(),objectId,actor:leaderLogin.user,filter:{office,team}} as unknown as NonNullable<Awaited<ReturnType<typeof import('../../lib/brokers/runtime').brokerContext>>>;
  const mapping=await teamLeaderOwnBrokerAssignment(state);assert.ok(mapping);assert.equal(mapping.assignedSalesperson,null);assert.equal(String(mapping.owner),String(leader.id));
  assert.equal(await teamLeaderOwnBrokerAssignment({...state,actor:{...leaderLogin.user,role:'salesperson'}}),null);
  const phone='8'+String(parseInt(suffix.slice(0,7),16)).padStart(9,'0').slice(-9),input={name:marker,agencyName:marker,email:marker+'-'+officeName+'@example.invalid',phone};
  const post=(token:string,body:unknown)=>POST(new Request('https://synthetic.example.invalid/api/crm/brokers',{method:'POST',headers:{origin:'https://synthetic.example.invalid',authorization:'JWT '+token,'content-type':'application/json'},body:JSON.stringify(body)}));
  const apiInput={...input,email:marker+'-'+officeName+'-api@example.invalid',phone:'6'+phone.slice(1),ownership:'self',assignedSalesperson:String(seller.id)};
  assert.equal((await post(sellerLogin.token,apiInput)).status,403);
  const apiInvite=await post(leaderLogin.token,apiInput);assert.equal(apiInvite.status,201);const apiId=(await apiInvite.json()).id;brokers.push(objectId(apiId));const apiBroker:Record<string,unknown>|null=await db.collection('crm-brokers').findOne({_id:objectId(apiId)});assert.equal(apiBroker?.assignedSalesperson,null);assert.equal(String(apiBroker?.owner),String(leader.id));
  const duplicate=await post(sellerLogin.token,{...apiInput,ownership:'salesperson'});assert.equal(duplicate.status,409);
  const id=await createInvitation(state,input,mapping,'https://synthetic.example.invalid',mail),broker=objectId(id);brokers.push(broker);let token=new URL(messages.at(-1)!.value!).hash.slice(1);
  assert.equal(await requestOtp({db,client:conn.getClient(),objectId} as never,token,mail),'sent');const oldOtp=messages.at(-1)!.value!;const oldSession=await verifyOtp({db,client:conn.getClient(),objectId} as never,token,oldOtp);assert.ok(oldSession);
  const corrected={name:marker+' corrected',email:marker+'-'+officeName+'-corrected@example.invalid',phone};await editAndResendInvitation(state,id,1,corrected,'https://synthetic.example.invalid',mail);assert.equal(await registrationSession({db,client:conn.getClient(),objectId} as never,oldSession),null);
  assert.equal(await verifyOtp({db,client:conn.getClient(),objectId} as never,token,oldOtp),null);token=new URL(messages.at(-1)!.value!).hash.slice(1);
  assert.equal(await requestOtp({db,client:conn.getClient(),objectId} as never,token,mail),'sent');const session=await verifyOtp({db,client:conn.getClient(),objectId} as never,token,messages.at(-1)!.value!);assert.ok(session);
  await saveDraft({db,client:conn.getClient(),objectId} as never,session,{...corrected,agencyName:marker,address:'Synthetic address',consent:true},true);
  const saved:Record<string,unknown>|null=await db.collection('crm-brokers').findOne({_id:broker});assert.equal(saved?.status,'registered');assert.ok(saved?.brokerId);assert.equal(String(saved?.owner),String(leader.id));assert.equal(String(saved?.invitedBy),String(leader.id));assert.equal(saved?.assignedSalesperson,null);
  const teamBroker=objectId();brokers.push(teamBroker);await db.collection('crm-brokers').insertOne({_id:teamBroker,name:marker,agencyName:marker,email:marker+'-'+officeName+'-team@example.invalid',phone:'7'+phone.slice(1),office,team,assignedSalesperson:objectId(String(seller.id)),invitedBy:objectId(String(seller.id)),status:'registered',revision:0,createdAt:new Date(),updatedAt:new Date()});
  const fetchList=(token:string,ownership:string)=>GET(new Request('https://synthetic.example.invalid/api/crm/brokers?ownership='+ownership,{headers:{authorization:'JWT '+token}}));
  const mine=await fetchList(leaderLogin.token,'mine');assert.equal(mine.status,200);const body=await mine.json();assert.ok(body.docs.some((b:{_id:string})=>String(b._id)===id));assert.equal(body.ownershipCounts.mine,1);assert.equal(body.ownershipCounts.team,1);
  const teamList=await fetchList(leaderLogin.token,'team');assert.equal(teamList.status,200);const teamBody=await teamList.json();assert.ok(!teamBody.docs.some((b:{_id:string})=>String(b._id)===id));assert.ok(teamBody.docs.some((b:{_id:string})=>String(b._id)===String(teamBroker)));
  const sellerList=await fetchList(sellerLogin.token,'all');assert.equal(sellerList.status,200);const sellerBody=await sellerList.json();assert.ok(!sellerBody.docs.some((b:{_id:string})=>String(b._id)===id));assert.ok(sellerBody.docs.some((b:{_id:string})=>String(b._id)===String(teamBroker)));
  assert.equal((await fetchList(sellerLogin.token,'mine')).status,403);
  leaderChecks.push({token:leaderLogin.token,id});
  console.log('PASS '+officeName+': own invitation, OTP, edit/resend, registration, Broker ID, ownership filters and salesperson isolation');
 }
 for(const current of leaderChecks){const other=leaderChecks.find(x=>x.id!==current.id)!;const response=await GET(new Request('https://synthetic.example.invalid/api/crm/brokers?ownership=all',{headers:{authorization:'JWT '+current.token}}));assert.equal(response.status,200);assert.ok(!(await response.json()).docs.some((b:{_id:string})=>String(b._id)===other.id));}
 console.log('PASS cross-office team leader isolation');
}finally{
 for(const name of ['crm-broker-private','crm-broker-activities','crm-broker-documents'])await db.collection(name).deleteMany({broker:{$in:brokers}});
 await db.collection('crm-brokers').deleteMany({_id:{$in:brokers}});await db.collection('crm-broker-counters').deleteMany({_id:{$in:offices}});await db.collection('users').deleteMany({_id:{$in:users.map(objectId)},email:{$regex:'^'+marker}});await db.collection('crm-teams').deleteMany({_id:{$in:teams},name:marker});await db.collection('crm-offices').deleteMany({_id:{$in:offices},name:{$regex:'^'+marker}});await conn.close();console.log('PASS exact synthetic fixture cleanup');
}
