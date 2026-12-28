import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {globalRotation,metaOfficeAssignment,metaPolicyAssignment,type EligibleSalesperson} from '../../lib/crm/global-rotation';

const roster:EligibleSalesperson[]=[
 {id:'n-1',officeId:'n',officeCode:'noida',teamId:'n-team',salespersonType:'office',rotationOrder:1},
 {id:'a-1',officeId:'a',officeCode:'ahmedabad',teamId:'a-team',salespersonType:'office',rotationOrder:1},
 {id:'n-2',officeId:'n',officeCode:'noida',teamId:'n-team',salespersonType:'office',rotationOrder:2},
 {id:'a-2',officeId:'a',officeCode:'ahmedabad',teamId:'a-team',salespersonType:'office',rotationOrder:2},
 {id:'individual',salespersonType:'individual',rotationOrder:1},
];

describe('direct Meta office rotation',()=>{
 it('alternates Noida and Ahmedabad without assigning an individual',()=>{
  assert.deepEqual(Array.from({length:8},(_,index)=>metaOfficeAssignment(roster,index+1)?.id),
   ['n-1','a-1','n-2','a-2','n-1','a-1','n-2','a-2']);
 });
 it('requires eligible members in both offices and excludes other offices',()=>{
  assert.equal(metaOfficeAssignment(roster.filter(person=>person.officeCode!=='ahmedabad'),1),undefined);
  assert.equal(metaOfficeAssignment([...roster,{id:'other',officeId:'o',officeCode:'other',teamId:'o-team'}],1)?.id,'n-1');
 });
 it('continues alternating when the office rosters have different sizes',()=>{
  const uneven:EligibleSalesperson[]=[...roster,{id:'n-3',officeId:'n',officeCode:'noida',teamId:'n-team',salespersonType:'office',rotationOrder:3}];
  assert.deepEqual(Array.from({length:12},(_,index)=>metaOfficeAssignment(uneven,index+1)?.id),
   ['n-1','a-1','n-2','a-2','n-3','a-1','n-1','a-2','n-2','a-1','n-3','a-2']);
 });
 it('leaves the existing general roster including individual salespeople',()=>{
  assert.deepEqual(globalRotation(roster).map(person=>person.id),['n-1','a-1','individual','n-2','a-2']);
 });
});

describe('database-ID Meta form routes',()=>{
 it('balances only reviewed offices and rotates within each office',()=>{
  const route={mode:'balanced-offices' as const,officeIds:['n','a']};
  assert.deepEqual(Array.from({length:8},(_,index)=>metaPolicyAssignment(roster,route,index+1)?.id),
   ['n-1','a-1','n-2','a-2','n-1','a-1','n-2','a-2']);
  assert.equal(metaPolicyAssignment(roster,{mode:'balanced-offices',officeIds:['n','missing']},1),undefined);
 });
 it('uses an office-specific salesperson roster without assigning an individual',()=>{
  assert.deepEqual(Array.from({length:4},(_,index)=>metaPolicyAssignment(roster,{mode:'office',officeId:'a'},index+1)?.id),
   ['a-1','a-2','a-1','a-2']);
 });
});
