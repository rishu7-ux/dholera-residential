import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {prepareNoidaLocalStagingEnvironment} from '../../lib/noida-staging-runtime';
import {metaConsentEvidence} from '../../lib/crm/meta-consent';
import {sheetsLead} from '../../lib/crm/meta-sheets';
const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
uri.searchParams.set('authSource','admin');uri.searchParams.set('tls','true');uri.searchParams.set('w','majority');
assert.equal(uri.hostname,'cluster0.zshxfui.mongodb.net');assert.equal(uri.pathname,'/omana-phase5-crm-stage-20261017a');
Object.assign(process.env,prepareNoidaLocalStagingEnvironment({NOIDA_LOCAL_STAGING_MODE:'1',MONGODB_URI:uri.toString(),PAYLOAD_SECRET:randomBytes(48).toString('hex'),NOIDA_SMTP_DELIVERY_ENABLED:'0'}));
process.env.CRM_EMAIL_NOTIFICATIONS_ENABLED='0';
const externalLeadId='1893942564956764';
const {ingestVerifiedMetaLead}=await import('../../lib/crm/meta-internal');
const {metaKey}=await import('../../lib/crm/meta-lead-input');
const fixtureEmail='synthetic-sheets-'+randomBytes(10).toString('hex')+'@example.invalid';
let ownsFixture=false;
let db:NonNullable<typeof mongoose.connection.db>|undefined;
try {
 await mongoose.connect(uri.toString(),{autoIndex:false});db=mongoose.connection.db;assert.ok(db);assert.equal(db.databaseName,'omana-phase5-crm-stage-20261017a');
 assert.equal(await db.collection('central-leads').countDocuments({idempotencyKey:metaKey(externalLeadId)}),0,'Approved synthetic ID already exists; do not alter it');
 const phone='9'+String(randomBytes(5).readUIntBE(0,5)%1000000000).padStart(9,'0');
 const policy=JSON.stringify({'2109761133313626':{disclosureVersion:'SYNTHETIC-SHEETS-v1',privacyPolicyUrl:'https://omanaprojects.com/privacy-policy',requiredCheckboxKeys:['synthetic_contact']}});
 const evidence=metaConsentEvidence('2109761133313626',[{checkbox_key:'synthetic_contact',is_checked:'1'}],policy);
 const env={...process.env,META_SHEETS_APPROVED_FORM_IDS:'2109761133313626',META_SHEETS_TEST_LEAD_IDS:externalLeadId,META_SHEETS_NOT_BEFORE:new Date(Date.now()-60000).toISOString(),META_FORM_CONSENT_POLICIES:policy};
 const input=sheetsLead({row:{id:'l:'+externalLeadId,form_id:'f:2109761133313626',created_time:new Date().toISOString(),full_name:'SYNTHETIC SHEETS TEST',phone_number:'p:+91'+phone,email:fixtureEmail,campaign_id:'123',campaign_name:'SYNTHETIC'},custom_disclaimer_responses:[{checkbox_key:'synthetic_contact',is_checked:'1'}]},env);
 ownsFixture=true;
 const results=await Promise.all([ingestVerifiedMetaLead(input),ingestVerifiedMetaLead(input)]);assert.equal(results.filter(r=>!r.duplicate).length,1);
 const stored=await db.collection('central-leads').findOne({idempotencyKey:metaKey(externalLeadId)});assert.ok(stored);assert.equal(stored.phone,phone);assert.equal(stored.attribution.ingestionChannel,'google-sheets');assert.equal(stored.attribution.campaignId,'123');assert.deepEqual(stored.attribution.consentEvidence.responses,evidence.responses);
 const counter=await db.collection('crm-assignment-counters').findOne({key:'crm-global-equal-distribution-v1'});
 const direct=await ingestVerifiedMetaLead({...input,phone:'+91'+phone,ingestionChannel:undefined});assert.equal(direct.duplicate,true);assert.equal(direct.id,String(stored._id));
 const contactDuplicate=await ingestVerifiedMetaLead({...input,externalLeadId:'sheets-contact-fixture-'+randomBytes(8).toString('hex'),phone:'+91'+phone,ingestionChannel:undefined});assert.equal(contactDuplicate.duplicate,true);assert.equal(contactDuplicate.id,String(stored._id));
 assert.equal((await db.collection('crm-assignment-counters').findOne({key:'crm-global-equal-distribution-v1'}))?.sequence,counter?.sequence);
 assert.equal(await db.collection('central-leads').countDocuments({idempotencyKey:metaKey(externalLeadId)}),1);
 if(stored.assignedSalesperson){const actor=await db.collection('users').findOne({_id:stored.assignedSalesperson});assert.ok(actor);assert.equal(String(stored.office||''),String(actor.office||''));}
 console.log('PASS TEST identity, concurrent Sheets insertion, direct/Sheets ID and normalized phone deduplication, attribution/consent storage, existing assignment scope and no duplicate rotation advance');
} finally {
 if(db&&ownsFixture){const leads=await db.collection('central-leads').find({idempotencyKey:metaKey(externalLeadId),email:fixtureEmail},{projection:{_id:1}}).toArray();const ids=leads.map(l=>l._id);if(ids.length){await db.collection('crm-activities').deleteMany({lead:{$in:ids}});await db.collection('central-leads').deleteMany({_id:{$in:ids},idempotencyKey:metaKey(externalLeadId)});}assert.equal(await db.collection('central-leads').countDocuments({idempotencyKey:metaKey(externalLeadId),email:fixtureEmail}),0);console.log('PASS exact synthetic-ID cleanup; TEST rotation not reset');}
 await mongoose.disconnect();
}
