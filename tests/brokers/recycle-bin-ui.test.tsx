import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import RecycleBinNav from '../../components/admin/RecycleBinNav';
import {RecycleBinEmpty,RecycleBinTabs} from '../../components/brokers/RecycleBinPresentation';
test('separate sidebar entry is visible only to Super Admin and exposes its active state',()=>{
 for(const role of ['salesperson','team-leader'])assert.equal(renderToStaticMarkup(<RecycleBinNav role={role} active collapsed={false} onClick={()=>{}}/>),'');
 const html=renderToStaticMarkup(<RecycleBinNav role="super-admin" active collapsed onClick={()=>{}}/>);
 assert.match(html,/aria-current="page"/);assert.match(html,/crm-nav__link--active/);assert.match(html,/title="Recycle Bin"/);
});
test('Brokers and Leads tabs have independent selected styles and accessible panel links',()=>{
 for(const tab of ['brokers','leads'] as const){
  const html=renderToStaticMarkup(<RecycleBinTabs tab={tab} onChange={()=>{}}/>);
  assert.equal((html.match(/role="tab"/g)||[]).length,2);
  assert.equal((html.match(/aria-selected="true"/g)||[]).length,1);
  assert.match(html,new RegExp(`id="recycle-tab-${tab}"[^>]*aria-selected="true"`));
  assert.match(html,/crm-recycle__tab--active/);assert.match(html,/aria-controls="recycle-panel"/);
 }
});
test('tab controls call only navigation callbacks and are disabled during restore',()=>{
 const changes:string[]=[];const tree=RecycleBinTabs({tab:'brokers',onChange:tab=>changes.push(tab),disabled:true});
 const buttons=tree.props.children;
 assert.ok(buttons.every((button:React.ReactElement<{disabled:boolean}>)=>button.props.disabled));
 buttons[1].props.onClick();assert.deepEqual(changes,['leads']);
});
test('empty state contains the requested message without a misleading Restore action',()=>{
 const html=renderToStaticMarkup(<RecycleBinEmpty/>);assert.match(html,/No deleted records found\./);assert.ok(!html.includes('<button'));assert.match(html,/crm-recycle__empty/);
});
