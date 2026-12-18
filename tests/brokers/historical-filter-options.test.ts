import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalBrokerFilterOptions} from '../../lib/brokers/filter-options';
type State=Parameters<typeof historicalBrokerFilterOptions>[0];
test('historical staff filters include inactive and missing users without granting assignment eligibility',async()=>{
  const rows=[{_id:{office:'office',team:'team',person:'inactive'},personName:'Synthetic inactive',personActive:false,officeName:'TEST',teamName:'TEST team'},{_id:{office:'office',team:'team',person:'deleted-user'}},{_id:{office:null,team:null,person:'individual'}}];
  const state={actor:{id:'admin',role:'super-admin',active:true},db:{collection:()=>({aggregate:()=>({toArray:async()=>rows})})}} as unknown as State;
  const scopes=await historicalBrokerFilterOptions(state);
  assert.deepEqual(scopes[0].salespeople,[{id:'inactive',name:'Synthetic inactive (inactive)'},{id:'deleted-user',name:'Former salesperson'}]);
  assert.equal(scopes[1].officeId,'individual');
  for(const actor of [{role:'salesperson',active:true},{role:'team-leader',active:true},{role:'super-admin',active:false}])await assert.rejects(historicalBrokerFilterOptions({...state,actor:{id:'test',...actor}}),/Super Admin/);
});
