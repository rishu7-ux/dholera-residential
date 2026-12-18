import { getPayload } from 'payload';
import config from '../../payload.config';
import { assignedTeamScope, isSuperAdmin, relationshipId } from '../crm/access';
import { type BrokerActor } from './policy';
import {dynamicBrokerScope,isIndividualBrokerActor} from './scope';
import {brokerDeploymentMode} from './deployment-policy';
import {originalBrokerInviters} from './attribution';

export async function brokerContext(request: Request) {
  if (!brokerDeploymentMode(process.env)) throw new Error('Broker registration is not enabled for this deployment');
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!user) return null;
  const actor = user as BrokerActor;
  const scope = dynamicBrokerScope(actor);
  if (!scope) return null;
  if (actor.role === 'team-leader' && !await assignedTeamScope(actor as Parameters<typeof assignedTeamScope>[0], payload)) return null;
  const connection = payload.db.connection;
  if (!connection?.db) throw new Error('Database unavailable');
  const objectId = (value: string) => new connection.base.Types.ObjectId(value);
  const filter: Record<string, unknown> = Object.fromEntries(Object.entries(scope).map(([k,v]) => [k,v === null ? null : objectId(String(v))]));
  filter.deletedAt = {$exists:false};
  if (actor.role === 'salesperson') {
    if(!isIndividualBrokerActor(actor))delete filter.assignedSalesperson;
    const legacy=await connection.db.collection('crm-brokers').find({office:filter.office,team:filter.team,deletedAt:{$exists:false},invitedBy:{$exists:false}},{projection:{_id:1,assignedSalesperson:1}}).toArray();
    const original=await originalBrokerInviters(connection.db,legacy);
    const legacyIds=[...original].filter(([,person])=>person===String(actor.id)).map(([id])=>objectId(id));
    filter.$or = [
      { invitedBy: objectId(String(actor.id)) },
      { _id: { $in: legacyIds } },
    ];
  }
  return { payload, actor, filter, db: connection.db, objectId, client: connection.getClient() };
}
export function sameOrigin(request: Request) { return request.headers.get('origin') === new URL(request.url).origin; }
export const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
export async function teamLeaderOwnBrokerAssignment(state: NonNullable<Awaited<ReturnType<typeof brokerContext>>>) {
  const {actor,db,objectId,payload}=state;
  if(actor.role!=='team-leader'||actor.active===false||!await assignedTeamScope(actor as Parameters<typeof assignedTeamScope>[0],payload))return null;
  const office=relationshipId(actor.office),team=relationshipId(actor.team),id=String(actor.id);
  if(![office,team,id].every(v=>/^[a-f\d]{24}$/i.test(v)))return null;
  const [o,t]=await Promise.all([db.collection('crm-offices').findOne({_id:objectId(office),active:true}),db.collection('crm-teams').findOne({_id:objectId(team),office:objectId(office),teamLeader:objectId(id),active:true})]);
  return o&&t?{office:objectId(office),team:objectId(team),assignedSalesperson:null,owner:objectId(id)}:null;
}
export async function brokerAssignment(state: NonNullable<Awaited<ReturnType<typeof brokerContext>>>, input: {office?:string; team?:string; assignedSalesperson?:string}) {
  const {actor, db, objectId} = state;
  const admin = isSuperAdmin(actor);
  const individualPerson = isIndividualBrokerActor(actor) ? String(actor.id) : admin && input.office === 'individual' ? input.assignedSalesperson : null;
  if(individualPerson){
    if(!/^[a-f\d]{24}$/i.test(individualPerson))return null;
    const person=await db.collection('users').findOne({_id:objectId(individualPerson),role:'salesperson',salespersonType:'individual',active:true,office:null,team:null});
    return person?{office:null,team:null,assignedSalesperson:person._id}:null;
  }
  const office = admin ? input.office : relationshipId(actor.office);
  const team = admin ? input.team : relationshipId(actor.team);
  const person = actor.role === 'salesperson' ? String(actor.id) : input.assignedSalesperson;
  if (![office,team,person].every(v => v && /^[a-f\d]{24}$/i.test(v))) return null;
  const mapping = { office: objectId(office!), team: objectId(team!), assignedSalesperson: objectId(person!) };
  const [officeRecord, teamRecord, userRecord] = await Promise.all([
    db.collection('crm-offices').findOne({_id:mapping.office,active:true}),
    db.collection('crm-teams').findOne({_id:mapping.team,office:mapping.office,active:true,salespeople:mapping.assignedSalesperson,...(actor.role==='team-leader'?{teamLeader:objectId(String(actor.id))}:{})}),
    db.collection('users').findOne({_id:mapping.assignedSalesperson,office:mapping.office,team:mapping.team,role:'salesperson',active:true,eligibleForAssignment:true}),
  ]);
  return officeRecord && teamRecord && userRecord ? mapping : null;
}

export async function brokerDatabase() {
  if(!brokerDeploymentMode(process.env))throw Error('Broker registration is not enabled for this deployment');
  const payload=await getPayload({config});const connection=payload.db.connection;
  if(!connection?.db)throw Error('Database unavailable');
  return {db:connection.db,client:connection.getClient(),objectId:(id?:string)=>new connection.base.Types.ObjectId(id)};
}
