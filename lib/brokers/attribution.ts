import mongoose from 'mongoose';

type Db = NonNullable<typeof mongoose.connection.db>;
type Broker = {_id?: unknown; invitedBy?: unknown; assignedSalesperson?: unknown};

function id(value: unknown): string | undefined {
  const text=String(value||'');
  return /^[a-f\d]{24}$/i.test(text)?text:undefined;
}

/** Resolve legacy invitations without changing Production broker records.
 * The first reassignment's previous assignee is the original inviter. */
export async function originalBrokerInviters(db:Db,brokers:Broker[],session?:mongoose.mongo.ClientSession):Promise<Map<string,string>>{
  const legacy=brokers.filter(b=>!id(b.invitedBy));
  const first=legacy.length?await db.collection('crm-broker-activities').aggregate([
    {$match:{broker:{$in:legacy.map(b=>b._id)},type:'reassigned'}},
    {$sort:{createdAt:1,_id:1}},
    {$group:{_id:'$broker',from:{$first:'$details.from'}}},
  ],{session}).toArray():[];
  const prior=new Map(first.map(row=>[String(row._id),id(row.from)]));
  const result=new Map<string,string>();
  for(const broker of brokers){
    const brokerId=id(broker._id);if(!brokerId)continue;
    const original=id(broker.invitedBy)||prior.get(brokerId)||(!prior.has(brokerId)?id(broker.assignedSalesperson):undefined);
    if(original)result.set(brokerId,original);
  }
  return result;
}

export async function originalBrokerInviterNames(db:Db,brokers:Broker[],objectId:(value:string)=>mongoose.mongo.ObjectId):Promise<Map<string,string>>{
  const original=await originalBrokerInviters(db,brokers);
  const people=await db.collection('users').find({_id:{$in:[...new Set(original.values())].map(value=>objectId(value))}},{projection:{name:1}}).toArray();
  const names=new Map(people.map(person=>[String(person._id),String(person.name||'')]));
  return new Map([...original].map(([broker,person])=>[broker,names.get(person)||'Unknown']));
}
