import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {metaKey,validateInternalMetaLead} from '../../lib/crm/meta-lead-input';
describe('internal Meta lead input',()=>{
 it('makes stable unique idempotency keys',()=>{const a=metaKey('synthetic_1');assert.match(a,/^[a-f\d]{8}-[a-f\d]{4}-5[a-f\d]{3}-a[a-f\d]{3}-[a-f\d]{12}$/);assert.equal(a,metaKey('synthetic_1'));assert.notEqual(a,metaKey('synthetic_2'))});
 it('requires contact consent and valid details, with optional campaign data',()=>{assert.doesNotThrow(()=>validateInternalMetaLead({externalLeadId:'synthetic_1',name:'Synthetic Test',phone:'9876543210',consent:true}));assert.throws(()=>validateInternalMetaLead({externalLeadId:'synthetic_1',name:'Synthetic Test',phone:'9876543210',consent:false}));assert.throws(()=>validateInternalMetaLead({externalLeadId:'synthetic_1',name:'',phone:'9876543210',consent:true}))});
});
