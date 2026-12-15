import assert from 'node:assert/strict';
import {it} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import EditInvitationModal from '../../components/brokers/EditInvitationModal';
import {editInvitationSchema} from '../../lib/brokers/edit-invitation';
it('normalizes corrected contacts and rejects unsupported modifications',()=>{
 assert.deepEqual(editInvitationSchema.parse({name:'  Synthetic  ',email:'Corrected@EXAMPLE.INVALID',phone:'+91 98765 43210'}),{name:'Synthetic',email:'corrected@example.invalid',phone:'9876543210'});
 for(const input of [{name:'',email:'x@example.invalid',phone:'9876543210'},{name:'X',email:'bad',phone:'9876543210'},{name:'X',email:'x@example.invalid',phone:'123'},{name:'X',email:'x@example.invalid',phone:'9876543210',assignedSalesperson:'unauthorized'}])assert.equal(editInvitationSchema.safeParse(input).success,false);
});
it('prefills the three permitted fields in the accessible correction dialog',()=>{
 const html=renderToStaticMarkup(React.createElement(EditInvitationModal,{broker:{_id:'012345678901234567890123',name:'Synthetic Name',email:'synthetic@example.invalid',phone:'9876543210',revision:1},onClose:()=>{},onSaved:()=>{}}));
 assert.ok(html.includes('role="dialog"'));assert.ok(html.includes('aria-modal="true"'));for(const value of ['Synthetic Name','synthetic@example.invalid','9876543210','Save &amp; Resend','Cancel'])assert.ok(html.includes(value));assert.equal((html.match(/<input/g)||[]).length,3);
});
