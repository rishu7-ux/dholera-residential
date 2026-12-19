import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {PermanentLeadDeleteForm,deleteConfirmationValid,deleteConfirmationError} from '../../components/brokers/PermanentLeadDeleteDialog';
const props={name:'SYNTHETIC <script> lead',busy:false,error:'',onCancel:()=>{},onConfirm:()=>{},onValidationError:()=>{}};
test('confirmation form explains irreversible deletion, escapes names and permits validation on click',()=>{
 const html=renderToStaticMarkup(<PermanentLeadDeleteForm {...props}/>);
 assert.match(html,/linked broker and audit history will remain/);assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('<script>'));assert.match(html,/Type DELETE to confirm/);assert.ok(!/<button type="submit"[^>]*disabled/.test(html));assert.match(html,/10–500 characters/);assert.match(html,/name="confirmation"/);assert.match(html,/name="reason"/);
});
test('validation accepts surrounding whitespace but rejects missing, lowercase and incomplete confirmation',()=>{
 for(const [confirmation,reason] of [['delete','SYNTHETIC sufficient reason'],['DELETE','short'],['DELETE',' '.repeat(15)],['DELETE','a'.repeat(501)],['DE\u200bLETE','SYNTHETIC sufficient reason']]){
  assert.equal(deleteConfirmationValid(confirmation,reason),false);assert.ok(deleteConfirmationError({confirmation,reason,disposable:false}));
 }
 for(const confirmation of ['DELETE',' DELETE ','\nDELETE\t'])assert.ok(deleteConfirmationValid(confirmation,'SYNTHETIC sufficient reason'));
 const source=readFileSync(new URL('../../components/brokers/RecycleBin.tsx',import.meta.url),'utf8');assert.ok(!source.includes('window.prompt'));assert.ok(!source.includes('window.confirm'));assert.match(source,/deleteInFlight.current=true/);
});
test('in-flight controls are disabled and server errors stay visible',()=>{
 const html=renderToStaticMarkup(<PermanentLeadDeleteForm {...props} busy error="Lead changed. Refresh and try again"/>);assert.match(html,/<button type="submit"[^>]*disabled/);assert.match(html,/role="alert"/);assert.match(html,/Lead changed/);
});
test('broker confirmation still requires explicit disposable classification',()=>{
 assert.match(deleteConfirmationError({confirmation:'DELETE',reason:'SYNTHETIC confirmed reason',disposable:false},'broker'),/Confirm that this broker/);
 assert.equal(deleteConfirmationError({confirmation:'DELETE',reason:'SYNTHETIC confirmed reason',disposable:true},'broker'),'');
 const html=renderToStaticMarkup(<PermanentLeadDeleteForm {...props} entity="broker"/>);assert.match(html,/junk, fake or test broker/);assert.match(html,/linked leads, retained documents/);assert.match(html,/type="checkbox"/);assert.match(html,/Also confirm the junk/);
});
