import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {globalRotation,metaOfficeRotation,type EligibleSalesperson} from '../../lib/crm/global-rotation';

const roster:EligibleSalesperson[]=[
 {id:'n-1',officeId:'n',officeCode:'noida',teamId:'n-team',salespersonType:'office',rotationOrder:1},
 {id:'a-1',officeId:'a',officeCode:'ahmedabad',teamId:'a-team',salespersonType:'office',rotationOrder:1},
 {id:'n-2',officeId:'n',officeCode:'noida',teamId:'n-team',salespersonType:'office',rotationOrder:2},
 {id:'a-2',officeId:'a',officeCode:'ahmedabad',teamId:'a-team',salespersonType:'office',rotationOrder:2},
 {id:'individual',salespersonType:'individual',rotationOrder:1},
];

describe('direct Meta office rotation',()=>{
 it('alternates Noida and Ahmedabad without assigning an individual',()=>{
  assert.deepEqual(metaOfficeRotation(roster).map(person=>person.id),['n-1','a-1','n-2','a-2']);
 });
 it('requires eligible members in both offices and excludes other offices',()=>{
  assert.deepEqual(metaOfficeRotation(roster.filter(person=>person.officeCode!=='ahmedabad')),[]);
  assert.deepEqual(metaOfficeRotation([...roster,{id:'other',officeId:'o',officeCode:'other',teamId:'o-team'}]).map(person=>person.id),['n-1','a-1','n-2','a-2']);
 });
 it('leaves the existing general roster including individual salespeople',()=>{
  assert.deepEqual(globalRotation(roster).map(person=>person.id),['n-1','a-1','individual','n-2','a-2']);
 });
});
