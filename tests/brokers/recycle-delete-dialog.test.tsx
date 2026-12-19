import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {PermanentLeadDeleteForm,deleteConfirmationValid} from '../../components/brokers/PermanentLeadDeleteDialog';
const props={name:'SYNTHETIC <script> lead',confirmation:'',reason:'',busy:false,error:'',onConfirmation:()=>{},onReason:()=>{},onCancel:()=>{},onConfirm:()=>{}};
test('confirmation form explains exactly what is removed, escapes names and starts disabled',()=>{
 const html=renderToStaticMarkup(<PermanentLeadDeleteForm {...props}/>);
 assert.match(html,/linked broker and audit history will remain/);assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('<script>'));assert.match(html,/Type DELETE to confirm/);assert.match(html,/<button type="submit"[^>]*disabled/);assert.match(html,/10–500 characters/);
});
test('invalid confirmation never submits and valid form sends exactly once without browser prompts',()=>{
 for(const [confirmation,reason] of [['delete','SYNTHETIC sufficient reason'],['DELETE','short'],[' DELETE','SYNTHETIC sufficient reason'],['DELETE',' '.repeat(15)],['DELETE','a'.repeat(501)]]){
  assert.equal(deleteConfirmationValid(confirmation,reason),false);let calls=0;const form=PermanentLeadDeleteForm({...props,confirmation,reason,onConfirm:()=>calls++});form.props.onSubmit({preventDefault(){}});assert.equal(calls,0);
 }
 let calls=0;const form=PermanentLeadDeleteForm({...props,confirmation:'DELETE',reason:'SYNTHETIC sufficient reason',onConfirm:()=>calls++});form.props.onSubmit({preventDefault(){}});assert.equal(calls,1);
 const source=readFileSync(new URL('../../components/brokers/RecycleBin.tsx',import.meta.url),'utf8');assert.ok(!source.includes('window.prompt'));assert.ok(!source.includes('window.confirm'));assert.match(source,/setDeleteRow\(null\)/);
});
test('in-flight submission cannot be repeated and server errors stay visible in the form',()=>{
 let calls=0;const form=PermanentLeadDeleteForm({...props,confirmation:'DELETE',reason:'SYNTHETIC sufficient reason',busy:true,onConfirm:()=>calls++});form.props.onSubmit({preventDefault(){}});assert.equal(calls,0);
 const html=renderToStaticMarkup(<PermanentLeadDeleteForm {...props} error="Lead changed. Refresh and try again"/>);assert.match(html,/role="alert"/);assert.match(html,/Lead changed/);
});

test('broker confirmation requires explicit disposable classification and explains link/document blockers',()=>{
 let calls=0;const base={...props,entity:'broker' as const,confirmation:'DELETE',reason:'SYNTHETIC confirmed reason',onConfirm:()=>calls++};
 PermanentLeadDeleteForm(base).props.onSubmit({preventDefault(){}});assert.equal(calls,0);
 PermanentLeadDeleteForm({...base,disposable:true}).props.onSubmit({preventDefault(){}});assert.equal(calls,1);
 const html=renderToStaticMarkup(<PermanentLeadDeleteForm {...base}/>);assert.match(html,/junk, fake or test broker/);assert.match(html,/linked leads, retained documents/);assert.match(html,/type="checkbox"/);
});
