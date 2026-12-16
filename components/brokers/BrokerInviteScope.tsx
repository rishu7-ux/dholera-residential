'use client';

export type InviteScope = {officeId:string;officeName:string;salespeople:{id:string;name:string}[]};
export default function BrokerInviteScope({role,scopes,office,own,person,onScope,onPerson}:{
  role:string;scopes:InviteScope[];office:string;own:boolean;person:string;
  onScope:(office:string,own:boolean)=>void;onPerson:(id:string)=>void;
}) {
  const personal=role==='team-leader'&&own;
  const scope=scopes.find(s=>s.officeId===office);
  return <>
    <label>CRM scope <select name="office" value={personal?'own-broker':office} disabled={role==='salesperson'} onChange={e=>onScope(e.target.value==='own-broker'?office:e.target.value,e.target.value==='own-broker')}>
      {scopes.map(s=><option key={s.officeId} value={s.officeId}>{s.officeName}</option>)}
      {role==='team-leader'&&<option value="own-broker">Own Broker</option>}
    </select></label>
    {!personal&&<label>Assigned salesperson <select name="assignedSalesperson" value={person} required onChange={e=>onPerson(e.target.value)}>
      <option value="" disabled>Select salesperson</option>
      {scope?.salespeople.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>}
  </>;
}
