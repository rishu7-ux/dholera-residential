import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {prepareNoidaLocalStagingEnvironment} from '../../lib/noida-staging-runtime';
import {metaConsentEvidence} from '../../lib/crm/meta-consent';
const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
uri.searchParams.set('authSource','admin');uri.searchParams.set('tls','true');uri.searchParams.set('w','majority');
assert.equal(uri.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(uri.pathname,'/omana-phase5-crm-stage-20261017a');
Object.assign(process.env,prepareNoidaLocalStagingEnvironment({NOIDA_LOCAL_STAGING_MODE:'1',MONGODB_URI:uri.toString(),PAYLOAD_SECRET:randomBytes(48).toString('hex'),NOIDA_SMTP_DELIVERY_ENABLED:'0'}));
process.env.CRM_EMAIL_NOTIFICATIONS_ENABLED='0';
const externalLeadId='consent-synthetic-'+randomBytes(12).toString('hex');
const {ingestVerifiedMetaLead}=await import('../../lib/crm/meta-internal');
const {metaKey}=await import('../../lib/crm/meta-lead-input');
let db:NonNullable<typeof mongoose.connection.db>|undefined;
try {
 await mongoose.connect(uri.toString(),{autoIndex:false});db=mongoose.connection.db;assert.ok(db);assert.equal(db.databaseName,'omana-phase5-crm-stage-20261017a');
 const evidence=metaConsentEvidence('789',[{checkbox_key:'contact',is_checked:'1'},{checkbox_key:'marketing',is_checked:''}],JSON.stringify({'789':{disclosureVersion:'SYNTHETIC-v1',privacyPolicyUrl:'https://omanaprojects.com/privacy-policy',requiredCheckboxKeys:['contact']}}));
 const input={externalLeadId,name:'SYNTHETIC CONSENT STORAGE TEST',phone:'9'+String(randomBytes(5).readUIntBE(0,5)%1000000000).padStart(9,'0'),email:externalLeadId+'@example.invalid',formId:'789',consent:true,consentEvidence:evidence};
 const result=await ingestVerifiedMetaLead(input);assert.equal(result.duplicate,false);
 const stored=await db.collection('central-leads').findOne({idempotencyKey:metaKey(externalLeadId)});assert.ok(stored);assert.deepEqual(stored.attribution.consentEvidence,evidence);assert.equal(stored.attribution.consentEvidence.responses[1].checked,false);assert.equal(stored.attribution.formId,'789');assert.ok(stored.consentRecordedAt);console.log('PASS isolated TEST identity, actual ingestion consent storage and readback; no Meta calls or email delivery');
} finally {
 if(db){const leads=await db.collection('central-leads').find({idempotencyKey:metaKey(externalLeadId)},{projection:{_id:1}}).toArray();const ids=leads.map(l=>l._id);if(ids.length){await db.collection('crm-activities').deleteMany({lead:{$in:ids}});await db.collection('central-leads').deleteMany({_id:{$in:ids},idempotencyKey:metaKey(externalLeadId)});}assert.equal(await db.collection('central-leads').countDocuments({idempotencyKey:metaKey(externalLeadId)}),0);console.log('PASS exact synthetic-ID cleanup; TEST rotation not reset');}
 await mongoose.disconnect();
}
