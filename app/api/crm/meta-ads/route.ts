import mongoose from 'mongoose';
import {getPayload} from 'payload';
import config from '../../../../payload.config';
import {assignedTeamScope,isSuperAdmin,relationshipId} from '../../../../lib/crm/access';
export const dynamic='force-dynamic';export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization','X-Content-Type-Options':'nosniff'};
const fail=(status:number,error:string)=>Response.json({error},{status,headers});
const valid=(id:string)=>/^[a-f\d]{24}$/i.test(id);
const oid=(id:string)=>new mongoose.Types.ObjectId(id);
export async function GET(request:Request){
 try{
  const payload=await getPayload({config});const {user}=await payload.auth({headers:request.headers});
  if(!user)return fail(401,'Authentication required');
  if(!isSuperAdmin(user)&&!['team-leader','salesperson'].includes(String(user.role)))return fail(403,'CRM access denied');
  const db=payload.db.connection?.db;if(!db)return fail(503,'CRM database unavailable');
  const query=new URL(request.url).searchParams,office=query.get('office')||'',person=query.get('person')||'';
  if(office&&office!=='individual'&&!valid(office)||person&&!valid(person))return fail(400,'Invalid filter');
  const actor=user as typeof user &{active?:boolean;salespersonType?:string};if(actor.active===false)return fail(403,'CRM access denied');
  const match:Record<string,unknown>={leadType:'meta-ads'};
  if(isSuperAdmin(user)){
   if(office==='individual'){
    if(!person)return fail(400,'Select an individual salesperson');
    const member=await db.collection('users').findOne({_id:oid(person),role:'salesperson',salespersonType:'individual',active:true},{projection:{_id:1}});
    if(!member)return fail(403,'CRM scope denied');match.assignedSalesperson=member._id;
   }else if(office)match.office=oid(office);
   if(person&&office!=='individual'){
    const member=await db.collection('users').findOne({_id:oid(person),role:'salesperson',...(office?{office:oid(office)}:{})},{projection:{_id:1}});
    if(!member)return fail(403,'Salesperson scope denied');match.assignedSalesperson=member._id;
   }
  }else if(user.role==='team-leader'){
   const scope=await assignedTeamScope(user,payload);if(!scope)return fail(403,'CRM team access denied');
   const ownOffice=relationshipId(user.office);if(!valid(ownOffice)||office&&office!==ownOffice)return fail(403,'CRM office access denied');
   match.office=oid(ownOffice);match.team=oid(scope.teamId);
   if(person){const member=await db.collection('users').findOne({_id:oid(person),office:oid(ownOffice),team:oid(scope.teamId),role:'salesperson'},{projection:{_id:1}});if(!member)return fail(403,'Salesperson scope denied');match.assignedSalesperson=member._id}
  }else{
   const id=String(user.id);if(!valid(id)||person&&person!==id)return fail(403,'Salesperson scope denied');match.assignedSalesperson=oid(id);
   if(actor.salespersonType==='individual'){if(office&&office!=='individual')return fail(403,'Office scope denied')}
   else{const ownOffice=relationshipId(user.office),team=relationshipId(user.team);if(!valid(ownOffice)||!valid(team)||office&&office!==ownOffice)return fail(403,'Office scope denied');match.office=oid(ownOffice);match.team=oid(team)}
  }
  const q=(query.get('q')||'').trim().slice(0,80),status=query.get('status')||'',campaign=query.get('campaign')||'';
  if(status&&!['hot','warm','cold','junk','eoi-done','booking-done','unclassified'].includes(status))return fail(400,'Invalid status');
  if(status)match.priority=status==='unclassified'?{$in:[null,'unclassified']}:status;
  if(campaign){if(campaign.length>160)return fail(400,'Invalid campaign');match['attribution.campaignId']=campaign}
  if(q){const safe=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');match.$or=[{name:{$regex:safe,$options:'i'}},{phone:{$regex:safe}},{'attribution.campaignName':{$regex:safe,$options:'i'}}]}
  const page=Math.max(1,Math.min(10000,Number(query.get('page'))||1));const leads=db.collection('central-leads');
  const [rows,total,priorities,campaigns,salespeople]=await Promise.all([
   leads.find(match,{projection:{name:1,phone:1,email:1,project:1,priority:1,status:1,office:1,team:1,assignedSalesperson:1,assignmentSequence:1,assignedAt:1,createdAt:1,updatedAt:1,attribution:1}}).sort({createdAt:-1,_id:-1}).skip((page-1)*25).limit(25).toArray(),
   leads.countDocuments(match),
   leads.aggregate([{$match:match},{$group:{_id:'$priority',count:{$sum:1}}}]).toArray(),
   leads.aggregate([{$match:match},{$group:{_id:{id:'$attribution.campaignId',name:'$attribution.campaignName'},total:{$sum:1},hot:{$sum:{$cond:[{$eq:['$priority','hot']},1,0]}},eoi:{$sum:{$cond:[{$eq:['$priority','eoi-done']},1,0]}},booking:{$sum:{$cond:[{$eq:['$priority','booking-done']},1,0]}}}},{$sort:{total:-1}},{$limit:100}]).toArray(),
   leads.aggregate([{$match:match},{$group:{_id:'$assignedSalesperson',total:{$sum:1},hot:{$sum:{$cond:[{$eq:['$priority','hot']},1,0]}},eoi:{$sum:{$cond:[{$eq:['$priority','eoi-done']},1,0]}},booking:{$sum:{$cond:[{$eq:['$priority','booking-done']},1,0]}}}},{$sort:{total:-1}},{$limit:100}]).toArray(),
  ]);
  const ids=[...new Set([...rows.map(r=>String(r.assignedSalesperson||'')),...salespeople.map(r=>String(r._id||''))].filter(valid))];
  const users=ids.length?await db.collection('users').find({_id:{$in:ids.map(oid)}},{projection:{name:1}}).toArray():[];
  const names=new Map(users.map(u=>[String(u._id),String(u.name||'Salesperson')]));
  return Response.json({connected:false,total,page,rows:rows.map(r=>({...r,assignedSalespersonName:names.get(String(r.assignedSalesperson))||'Unassigned'})),priorities:Object.fromEntries(priorities.map(r=>[String(r._id||'unclassified'),r.count])),campaigns,salespeople:salespeople.map(r=>({...r,name:names.get(String(r._id))||'Unassigned'}))},{headers});
 }catch{return fail(503,'Meta Ads view unavailable')}
}
