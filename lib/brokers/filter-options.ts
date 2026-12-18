import {isSuperAdmin} from '../crm/access';
import type {brokerContext} from './runtime';
type State=NonNullable<Awaited<ReturnType<typeof brokerContext>>>;

/** Historical filters follow saved broker assignments, independently of staff
 * eligibility for new invitations. No account is reactivated or reassigned. */
export async function historicalBrokerFilterOptions(state:Pick<State,'actor'|'db'>){
  if(state.actor.active===false||!isSuperAdmin(state.actor))throw Error('Super Admin access required');
  const rows=await state.db.collection('crm-brokers').aggregate([
    {$group:{_id:{office:'$office',team:'$team',person:'$assignedSalesperson'}}},
    {$lookup:{from:'users',localField:'_id.person',foreignField:'_id',as:'person'}},
    {$lookup:{from:'crm-offices',localField:'_id.office',foreignField:'_id',as:'office'}},
    {$lookup:{from:'crm-teams',localField:'_id.team',foreignField:'_id',as:'team'}},
    {$project:{_id:1,personName:{$arrayElemAt:['$person.name',0]},personActive:{$arrayElemAt:['$person.active',0]},officeName:{$arrayElemAt:['$office.name',0]},teamName:{$arrayElemAt:['$team.name',0]}}},
  ],{maxTimeMS:15000}).toArray();
  const scopes=new Map<string,{officeId:string;officeName:string;teamId:string;teamName:string;salespeople:{id:string;name:string}[]}>();
  for(const row of rows){
    const officeId=row._id.office?String(row._id.office):'individual',teamId=row._id.team?String(row._id.team):'';
    const key=`${officeId}/${teamId}`;
    if(!scopes.has(key))scopes.set(key,{officeId,officeName:row.officeName||(officeId==='individual'?'Individual CRM':'Former office'),teamId,teamName:row.teamName||'Former team',salespeople:[]});
    if(row._id.person)scopes.get(key)!.salespeople.push({id:String(row._id.person),name:(row.personName||'Former salesperson')+(row.personActive===false?' (inactive)':'')});
  }
  return [...scopes.values()];
}
