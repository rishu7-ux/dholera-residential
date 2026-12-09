import {it} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import vm from 'node:vm';
const code=readFileSync(new URL('../../scripts/meta-sheets/Code.gs',import.meta.url),'utf8');
class Sheet{
 constructor(name,rows){this.name=name;this.rows=rows;this.writes=0;}
 getName(){return this.name} getLastRow(){return this.rows.length} getLastColumn(){return this.rows[0].length}
 appendRow(r){this.rows.push(r);this.writes++;return this}
 getDataRange(){return{getValues:()=>this.rows,getDisplayValues:()=>this.rows.map(r=>r.map(String))}}
 getRange(row,col,num,width){return{getValues:()=>this.rows.slice(row-1,row-1+num).map(r=>r.slice(col-1,col-1+width)),getDisplayValues:()=>this.rows.slice(row-1,row-1+num).map(r=>r.slice(col-1,col-1+width).map(String)),setValues:values=>{this.writes++;values.forEach((r,i)=>r.forEach((v,j)=>this.rows[row-1+i][col-1+j]=v))}}}
}
function fixture(codes=[200]){
 const p={ENABLED:'1',CRM_ENDPOINT:'https://synthetic.vercel.app/api/meta/sheets',CRM_SHARED_SECRET:'s'.repeat(48),TEST_LEAD_IDS:'1893942564956764',APPROVED_FORM_IDS:'2109761133313626',NOT_BEFORE:'2026-01-01T00:00:00Z',SPREADSHEET_ID:'synthetic',SOURCE_TAB:'Meta Leads'};
 const source=new Sheet('Meta Leads',[['id','form_id','created_time','full_name','phone_number','lead_status'],['l:1893942564956764','f:2109761133313626',new Date(),'SYNTHETIC','p:+919876543210','DO NOT TOUCH']]);
 const ledger=new Sheet('CRM Sync State',[]),evidence=new Sheet('CRM Consent Evidence',[['lead_id','form_id','provider_responses_json'],['1893942564956764','2109761133313626',JSON.stringify([{checkbox_key:'synthetic_contact',is_checked:'1'}])]]);
 const sheets={'Meta Leads':source,'CRM Sync State':ledger,'CRM Consent Evidence':evidence},requests=[],logs=[];
 const ctx={Date,console:{log:x=>logs.push(x)},PropertiesService:{getScriptProperties:()=>({getProperty:k=>p[k],setProperty:(k,v)=>p[k]=v})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},SpreadsheetApp:{openById:()=>({getSheetByName:n=>sheets[n],insertSheet:n=>sheets[n]=new Sheet(n,[])})},Utilities:{Charset:{UTF_8:'utf8'},computeHmacSha256Signature:(value,secret)=>[...createHmac('sha256',secret).update(value).digest()].map(b=>b>127?b-256:b)},UrlFetchApp:{fetch:(url,options)=>{requests.push(options);assert.equal(options.followRedirects,false);const expected='sha256='+createHmac('sha256',p.CRM_SHARED_SECRET).update(options.headers['X-Omana-Timestamp']+'.'+options.payload).digest('hex');assert.equal(options.headers['X-Omana-Signature'],expected);const status=codes.shift()||200;return{getResponseCode:()=>status,getContentText:()=>JSON.stringify(status===200?{ok:true,duplicate:false}:{code:status===422?'CONSENT_EVIDENCE_REQUIRED':'RETRY_REQUIRED'})}}}};
 vm.createContext(ctx);vm.runInContext(code,ctx);return{ctx,p,source,ledger,evidence,requests,logs};
}
it('polling signs exact bytes, never writes source/lead_status, and checkpoints success',()=>{const f=fixture();f.ctx.pollOmanaMetaTest();assert.equal(f.requests.length,1);assert.equal(f.source.writes,0);assert.equal(f.source.rows[1][5],'DO NOT TOUCH');const body=JSON.parse(f.requests[0].payload);assert.ok(!('lead_status'in body.row));assert.equal(body.custom_disclaimer_responses[0].is_checked,'1');assert.equal(f.ledger.rows[1][1],'DONE');f.ctx.pollOmanaMetaTest();assert.equal(f.requests.length,1);assert.ok(!f.logs.join().includes('SYNTHETIC'));assert.ok(!f.logs.join().includes(f.p.CRM_SHARED_SECRET))});
it('transient failure retries from durable ledger and preserves duplicate safety',()=>{const f=fixture([503,200]);f.ctx.pollOmanaMetaTest();assert.equal(f.ledger.rows[1][1],'RETRY');f.ctx.pollOmanaMetaTest();assert.equal(f.requests.length,1);f.ledger.rows[1][3]=0;f.ctx.pollOmanaMetaTest();assert.equal(f.requests.length,2);assert.equal(f.ledger.rows[1][1],'DONE')});
it('missing evidence is sent as null and consent rejection is held, never inferred',()=>{const f=fixture([422]);f.evidence.rows=f.evidence.rows.slice(0,1);f.ctx.pollOmanaMetaTest();assert.equal(JSON.parse(f.requests[0].payload).custom_disclaimer_responses,null);assert.equal(f.ledger.rows[1][1],'BLOCKED');assert.equal(f.ledger.rows[1][4],'CONSENT_EVIDENCE_REQUIRED')});
it('unapproved, historical and disabled rows cannot send',()=>{const f=fixture();f.p.ENABLED='0';f.ctx.pollOmanaMetaTest();f.p.ENABLED='1';f.p.TEST_LEAD_IDS='999';f.ctx.pollOmanaMetaTest();f.p.TEST_LEAD_IDS='1893942564956764';f.p.NOT_BEFORE=new Date(Date.now()+600000).toISOString();f.ctx.pollOmanaMetaTest();assert.equal(f.requests.length,0);assert.equal(f.source.writes,0)});
