import mongoose from 'mongoose';
import {brokerCollections,brokerTtlPlan} from '../lib/brokers/index-protection.ts';

// Read-only inventory. Supply an authorized read-only connection string outside the repo.
const uri=process.env.BROKER_INVENTORY_URI;
const expectedHost=process.env.BROKER_INVENTORY_EXPECTED_HOST;
const expectedDb=process.env.BROKER_INVENTORY_EXPECTED_DB;
if(!uri||!expectedHost||!expectedDb)throw Error('Explicit URI, expected host and database are required');
const target=new URL(uri);
if(target.hostname!==expectedHost||decodeURIComponent(target.pathname.slice(1))!==expectedDb)throw Error('Database identity mismatch');

const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000,readPreference:'secondaryPreferred'});
const key=value=>value==null?'unassigned':String(value);
const bucket=()=>({invited:0,inProgress:0,registered:0,other:0});
try{
  await client.connect();
  const db=client.db(expectedDb);
  const collections=new Set((await db.listCollections({}, {nameOnly:true}).toArray()).map(item=>item.name));
  const indexes={};
  for(const name of brokerCollections)indexes[name]=collections.has(name)?await db.collection(name).indexes():[];
  const [offices,teams,users]=await Promise.all([
    db.collection('crm-offices').find({},{projection:{_id:1,name:1,code:1,active:1}}).toArray(),
    db.collection('crm-teams').find({},{projection:{_id:1,name:1,office:1,active:1}}).toArray(),
    db.collection('users').find({role:{$in:['salesperson','team-leader']}},{projection:{_id:1,name:1,email:1,role:1,active:1,office:1,team:1,hidden:1,disabled:1,eligibleForAssignment:1}}).toArray(),
  ]);
  const officeById=new Map(offices.map(row=>[key(row._id),row]));
  const teamById=new Map(teams.map(row=>[key(row._id),row]));
  const userById=new Map(users.map(row=>[key(row._id),row]));
  const rows=new Map();
  const rowFor=(officeId,teamId,userId)=>{
    const id=[officeId,teamId,userId].join('/');
    if(!rows.has(id)){
      const office=officeById.get(officeId),team=teamById.get(teamId),user=userById.get(userId);
      rows.set(id,{officeId,office:office?.name||office?.code||'Unknown',teamId,team:team?.name||'Unknown',salespersonId:userId,salesperson:user?.name||'Unknown',email:user?.email||null,accountStatus:user?{active:user.active!==false,disabled:user.disabled===true,hidden:user.hidden===true,eligibleForAssignment:user.eligibleForAssignment===true}:null,counts:bucket()});
    }
    return rows.get(id);
  };
  for(const user of users)rowFor(key(user.office),key(user.team),key(user._id));
  const totals=bucket(),byOffice=new Map(),byStatus={};
  if(collections.has('crm-brokers')){
    const cursor=db.collection('crm-brokers').find({},{projection:{_id:1,status:1,office:1,team:1,assignedSalesperson:1,owner:1,invitedBy:1},batchSize:200});
    for await(const broker of cursor){
      const officeId=key(broker.office),teamId=key(broker.team),userId=key(broker.assignedSalesperson||broker.owner||broker.invitedBy);
      const status=broker.status==='invited'?'invited':broker.status==='in-progress'?'inProgress':broker.status==='registered'?'registered':'other';
      rowFor(officeId,teamId,userId).counts[status]++;
      totals[status]++;
      if(!byOffice.has(officeId))byOffice.set(officeId,bucket());
      byOffice.get(officeId)[status]++;
      byStatus[String(broker.status||'missing')]=(byStatus[String(broker.status||'missing')]||0)+1;
    }
  }
  const deletionAudit={automatic:0,manual:0,unknown:0};
  if(collections.has('crm-broker-activities')){
    const audit=db.collection('crm-broker-activities').aggregate([
      {$match:{type:{$in:['broker-auto-deleted','broker-deleted']}}},
      {$group:{_id:{broker:'$broker',type:'$type'},count:{$sum:1}}},
    ],{maxTimeMS:30000,allowDiskUse:false});
    for await(const item of audit){
      if(item._id.type==='broker-auto-deleted')deletionAudit.automatic++;
      else if(item._id.type==='broker-deleted')deletionAudit.manual++;
      else deletionAudit.unknown++;
    }
  }
  console.log(JSON.stringify({host:expectedHost,database:expectedDb,readOnly:true,generatedAt:new Date().toISOString(),totals,byStatus,byOffice:[...byOffice].map(([officeId,counts])=>({officeId,office:officeById.get(officeId)?.name||'Unknown',counts})),bySalesperson:[...rows.values()],deletionAuditDistinctBrokers:deletionAudit,brokerTtlIndexes:brokerTtlPlan(indexes)},null,2));
}finally{await client.close();}
