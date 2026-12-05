import assert from "node:assert/strict";
import test from "node:test";
import {globalRotation, type EligibleSalesperson} from "../../lib/crm/global-rotation";

const roster: EligibleSalesperson[] = [
  ...Array.from({length: 7}, (_, i) => ({id:`n${i+1}`,officeId:"n",officeCode:"noida",teamId:"nt",rotationOrder:i+1})),
  ...Array.from({length: 7}, (_, i) => ({id:`a${i+1}`,officeId:"a",officeCode:"ahmedabad",teamId:"at",rotationOrder:i+1})),
  ...Array.from({length: 2}, (_, i) => ({id:`i${i+1}`,salespersonType:"individual" as const,rotationOrder:i+1})),
];
test("requested 7/7/2 distribution and one turn per person per cycle", () => {
  const cycle=globalRotation(roster);assert.equal(cycle.length,16);assert.equal(new Set(cycle.map(x=>x.id)).size,16);
  assert.deepEqual(cycle.slice(0,8).map(x=>x.id),["n1","a1","i1","n2","a2","i2","n3","a3"]);
  for(const [count,expected] of [[10,[4,4,2]],[16,[7,7,2]],[20,[9,8,3]],[50,[22,22,6]],[80,[35,35,10]],[160,[70,70,20]],[500,[219,218,63]]] as const){
    const actual=[0,0,0];for(let i=0;i<count;i++){const p=cycle[i%cycle.length];actual[p.salespersonType==="individual"?2:p.officeId==="n"?0:1]++}
    assert.deepEqual(actual,expected);
  }
});
test("new offices and eligibility changes produce a stable complete cycle",()=>{
  const added={id:"t1",officeId:"t",officeCode:"thane",teamId:"tt",rotationOrder:1};
  const cycle=globalRotation([...roster,added]);assert.equal(cycle.length,17);assert.equal(cycle[2].id,"t1");
  assert.equal(globalRotation(roster.filter(p=>p.id!=="a1")).length,15);
  assert.deepEqual(globalRotation([]),[]);
});
