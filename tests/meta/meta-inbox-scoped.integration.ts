import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {enqueueMetaNotices,processMetaInbox} from '../../lib/crm/meta-inbox';

const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
uri.searchParams.set('authSource','admin');uri.searchParams.set('tls','true');uri.searchParams.set('w','majority');
assert.equal(uri.hostname,'cluster0.zshxfui.mongodb.net');
assert.equal(uri.pathname,'/omana-phase5-crm-stage-20261017a');
assert.equal(decodeURIComponent(uri.username),'noida_stage_app');
const client=new mongoose.mongo.MongoClient(uri.toString());
const page=`9${Date.now()}${randomBytes(3).toString('hex').replace(/[a-f]/g,'1')}`;
const ids=['1','2'].map(leadId=>`${page}:${leadId}`);
try{
 await client.connect();const db=client.db();
 assert.equal(db.databaseName,'omana-phase5-crm-stage-20261017a');
 await enqueueMetaNotices(db,[{pageId:page,leadId:'1'},{pageId:page,leadId:'2'}]);
 const processed:string[]=[];
 const result=await processMetaInbox(db,async id=>{processed.push(id);return {externalLeadId:id,name:'SYNTHETIC',phone:'9998887776',consent:true}},async()=>({id:'synthetic-result',duplicate:false}),2,[ids[0]]);
 assert.deepEqual(processed,['1']);assert.equal(result.completed,1);
 const inbox=db.collection<{_id:string;state:string}>('crm-meta-webhook-inbox');
 assert.equal((await inbox.findOne({_id:ids[0]}))?.state,'done');
 assert.equal((await inbox.findOne({_id:ids[1]}))?.state,'queued');
 console.log('PASS Preview worker processes only the admitted webhook job');
}finally{
 try{await client.db().collection<{_id:string}>('crm-meta-webhook-inbox').deleteMany({_id:{$in:ids}})}finally{await client.close()}
}
