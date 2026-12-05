import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {globalRotation,type EligibleSalesperson} from '../../lib/crm/global-rotation';
const office=(code:string,count:number):EligibleSalesperson[]=>Array.from({length:count},(_,index)=>({id:`${code}-${index+1}`,officeId:code,officeCode:code,teamId:`team-${code}`,rotationOrder:index+1}));
const individuals=(count:number):EligibleSalesperson[]=>Array.from({length:count},(_,index)=>({id:`individual-${index+1}`,salespersonType:'individual',rotationOrder:index+1}));
const cycle=(roster:EligibleSalesperson[],leads:number)=>{const rotation=globalRotation(roster);return Array.from({length:leads},(_,index)=>rotation[index%rotation.length].id)};
describe('Meta leads reuse the global eligible rotation',()=>{
 it('gives each of two offices and three individuals a turn before any repeat',()=>{const ids=cycle([...office('noida',7),...office('ahmedabad',7),...individuals(3)],17);assert.equal(new Set(ids).size,17);assert.deepEqual(ids.slice(0,6),['noida-1','ahmedabad-1','individual-1','noida-2','ahmedabad-2','individual-2']);assert.equal(cycle([...office('noida',7),...office('ahmedabad',7),...individuals(3)],34).filter(id=>id==='individual-3').length,2)});
 it('supports zero individual salespeople and a newly added eligible person',()=>{const base=[...office('noida',7),...office('ahmedabad',7)];assert.equal(new Set(cycle(base,14)).size,14);const expanded=[...base,...office('noida',8).slice(7)];assert.equal(new Set(cycle(expanded,15)).size,15);assert.ok(cycle(expanded,15).includes('noida-8'))});
 it('skips inactive or excluded staff supplied by the eligibility query',()=>{const eligible=[...office('noida',2),...office('ahmedabad',2),...individuals(3)].filter(person=>person.id!=='noida-2'&&person.id!=='individual-2');const ids=cycle(eligible,20);assert.ok(!ids.includes('noida-2'));assert.ok(!ids.includes('individual-2'));assert.equal(new Set(ids).size,5)});
});
