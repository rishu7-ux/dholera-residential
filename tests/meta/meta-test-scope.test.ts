import {it} from 'node:test';import assert from 'node:assert/strict';
import {admitMetaTestLead,metaLeadAllowedInEnvironment} from '../../lib/crm/meta-test-scope';
import {retrieveMetaLead} from '../../lib/crm/meta-webhook';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',NOIDA_STAGING_PROJECT_ID:'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',NOIDA_STAGING_MODE:'1',NOIDA_SMTP_DELIVERY_ENABLED:'0',CRM_EMAIL_NOTIFICATIONS_ENABLED:'0',MONGODB_URI:'mongodb+srv://noida_stage_app:synthetic-password@cluster0.zshxfui.mongodb.net/omana-phase5-crm-stage-20261017a?authSource=admin&tls=true',META_TEST_ONLY:'1',META_TEST_LEAD_IDS:'123,456'};
it('allows only recorded synthetic IDs under verified TEST identity',()=>{assert.equal(metaLeadAllowedInEnvironment('123',env),true);assert.equal(metaLeadAllowedInEnvironment('999',env),false);assert.equal(metaLeadAllowedInEnvironment('123',{...env,META_TEST_LEAD_IDS:''}),false)});
it('fails closed for missing guard, malformed IDs or wrong database/project',()=>{for(const override of [{META_TEST_ONLY:'0'},{META_TEST_LEAD_IDS:'*'},{MONGODB_URI:env.MONGODB_URI.replace('omana-phase5-crm-stage-20261017a','test')},{VERCEL_PROJECT_ID:'wrong'}])assert.throws(()=>metaLeadAllowedInEnvironment('123',{...env,...override}))});
it('never carries synthetic settings into Production',()=>{assert.throws(()=>metaLeadAllowedInEnvironment('123',{...env,VERCEL_ENV:'production'}));assert.equal(metaLeadAllowedInEnvironment('123',{VERCEL_ENV:'production'}),true)});
it('blocks non-test retrieval before Graph request',async()=>{let fetched=false;await assert.rejects(retrieveMetaLead('999','789',{...env,META_EXTERNAL_ENABLED:'1',META_PAGE_ACCESS_TOKEN:'synthetic',META_APP_SECRET:'synthetic',META_PAGE_ID:'789',META_GRAPH_API_VERSION:'v27.0'},async()=>{fetched=true;throw Error()}));assert.equal(fetched,false)});

const admission={...env,META_TEST_LEAD_IDS:'',META_TEST_DYNAMIC_ADMISSION:'1',META_EXTERNAL_ENABLED:'1',META_TEST_ADMISSION_FORM_ID:'2513709082489017',META_APPROVED_FORM_IDS:'2513709082489017',META_PAGE_ACCESS_TOKEN:'synthetic-private-token',META_APP_SECRET:'synthetic-private-secret',META_GRAPH_API_VERSION:'v27.0',META_TEST_NOT_BEFORE:'2026-12-17T00:00:00.000Z',META_TEST_ADMISSION_EXPIRES_AT:'2026-12-18T23:59:59.000Z'};
const mockGraph=(created_time:string,form_id='2513709082489017',listed=true)=>async(input:RequestInfo|URL)=>new Response(JSON.stringify(new URL(String(input)).pathname.endsWith('/test_leads')?{data:listed?[{id:'999'}]:[]}:{id:'999',form_id,created_time}),{status:200});
it('admits only a Meta-listed test lead from the exact form and window',async()=>{
 const now=new Date().toISOString();const scoped={...admission,META_TEST_NOT_BEFORE:new Date(Date.now()-60000).toISOString(),META_TEST_ADMISSION_EXPIRES_AT:new Date(Date.now()+60000).toISOString()};
 assert.equal(await admitMetaTestLead('999',scoped,mockGraph(now) as typeof fetch),true);
 assert.equal(await admitMetaTestLead('999',scoped,mockGraph(now,'wrong') as typeof fetch),false);
 assert.equal(await admitMetaTestLead('999',scoped,mockGraph(now,undefined,false) as typeof fetch),false);
 assert.equal(await admitMetaTestLead('999',scoped,mockGraph(new Date(Date.now()-120000).toISOString()) as typeof fetch),false);
});
it('keeps Preview admission disabled outside its short window and rejects Production',async()=>{
 let fetched=false;const noFetch=async()=>{fetched=true;throw Error()};
 assert.equal(await admitMetaTestLead('999',{...admission,META_TEST_NOT_BEFORE:'2026-12-16T00:00:00.000Z',META_TEST_ADMISSION_EXPIRES_AT:'2026-12-16T01:00:00.000Z'},noFetch as typeof fetch),false);
 assert.equal(fetched,false);
 await assert.rejects(admitMetaTestLead('999',{...admission,VERCEL_ENV:'production'},noFetch as typeof fetch));
});
