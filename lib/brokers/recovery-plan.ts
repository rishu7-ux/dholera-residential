type RecordData=Record<string,unknown>;
export type RecoveryDecision={sourceId:string;decision:'already-present'|'conflict'|'manual-deletion-review'|'deletion-reason-unknown'|'prepared';reason:string};
const id=(value:unknown)=>value==null?'':String(value);
const contact=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():'';

/** Preparation only. Never mutates either snapshot or writes to a database.
 * Preserve the complete source BSON during an approved insert; this decision
 * does not reconstruct records from activity logs or infer registration. */
export function planBrokerRecovery(source:RecordData[],current:RecordData[],activities:RecordData[]):RecoveryDecision[]{
  const ids=new Set(current.map(row=>id(row._id)));
  const brokerIds=new Set(current.map(row=>id(row.brokerId)).filter(Boolean));
  const emails=new Set(current.map(row=>contact(row.email)).filter(Boolean));
  const phones=new Set(current.map(row=>id(row.phone)).filter(Boolean));
  return source.map(row=>{
    const sourceId=id(row._id);
    if(!/^[a-f\d]{24}$/i.test(sourceId))return {sourceId,decision:'conflict',reason:'Source identity requires review'};
    if(ids.has(sourceId))return {sourceId,decision:'already-present',reason:'Existing Production record must not be overwritten'};
    const history=activities.filter(activity=>id(activity.broker)===sourceId);
    if(history.some(activity=>activity.type==='broker-deleted'))return {sourceId,decision:'manual-deletion-review',reason:'Manual deletion evidence requires explicit review before restoration'};
    if((row.brokerId&&brokerIds.has(id(row.brokerId)))||(row.email&&emails.has(contact(row.email)))||(row.phone&&phones.has(id(row.phone))))return {sourceId,decision:'conflict',reason:'Broker ID or contact conflicts with an existing or prepared record'};
    if(row.status==='registered'&&!row.brokerId)return {sourceId,decision:'conflict',reason:'Original registered Broker ID unavailable; do not generate a replacement'};
    if(!history.some(activity=>activity.type==='broker-auto-deleted'))return {sourceId,decision:'deletion-reason-unknown',reason:'Missing from current snapshot; deletion reason unverified'};
    ids.add(sourceId);if(row.brokerId)brokerIds.add(id(row.brokerId));if(row.email)emails.add(contact(row.email));if(row.phone)phones.add(id(row.phone));
    return {sourceId,decision:'prepared',reason:'Automatic deletion audit found; original source record retained for approval'};
  });
}
