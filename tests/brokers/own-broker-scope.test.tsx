import assert from 'node:assert/strict';
import {it} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import BrokerInviteScope from '../../components/brokers/BrokerInviteScope';
const scopes=[{officeId:'office-a',officeName:'Existing Office A',salespeople:[{id:'person-a',name:'Existing Salesperson'}]},{officeId:'office-b',officeName:'Existing Office B',salespeople:[]}];
const props={role:'team-leader',scopes,office:'office-a',own:false,person:'',onScope:()=>{},onPerson:()=>{}};
it('keeps existing scopes and requires a salesperson for normal invitations',()=>{
 const html=renderToStaticMarkup(<BrokerInviteScope {...props}/>);
 for(const text of ['Existing Office A','Existing Office B','Existing Salesperson','Own Broker'])assert.ok(html.includes(text));
 assert.match(html,/<select name="assignedSalesperson" required=""/);
});
it('own broker is selected without a salesperson control or required salesperson',()=>{
 const html=renderToStaticMarkup(<BrokerInviteScope {...props} own person="stale-person"/>);
 assert.ok(html.includes('value="own-broker" selected=""'));
 assert.ok(html.includes('CRM scope'));assert.ok(!html.includes('name="assignedSalesperson"'));
});
it('does not offer own broker to salespersons or Super Admin',()=>{
 for(const role of ['salesperson','super-admin']){
  const html=renderToStaticMarkup(<BrokerInviteScope {...props} role={role} own/>);
  assert.ok(!html.includes('Own Broker'));assert.ok(html.includes('name="assignedSalesperson"'));assert.ok(html.includes('required=""'));
 }
});
it('own selection preserves the real office and switching back restores assigned mode',()=>{
 const selected:{office:string;own:boolean}[]=[];
 const tree=BrokerInviteScope({...props,onScope:(office,own)=>selected.push({office,own})});
 const select=tree.props.children[0].props.children[1];
 select.props.onChange({target:{value:'own-broker'}});select.props.onChange({target:{value:'office-a'}});
 assert.deepEqual(selected,[{office:'office-a',own:true},{office:'office-a',own:false}]);
});
