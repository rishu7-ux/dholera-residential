import test from 'node:test';
import assert from 'node:assert/strict';
import {requiredChecks, verifyReleaseEvidence, verifyPlatformEnforcement, releaseContext, regressionContext, verifyDeploymentCheckRun} from '../../scripts/release/deployment-safety.mjs';
const now = Date.parse('2026-12-04T12:00:00Z');
const evidence = () => ({deploymentId:'dpl_ABC123',commit:'a'.repeat(40),sourceArchiveSha256:'b'.repeat(64),rollbackDeploymentId:'dpl_OLD123',verifiedAtUTC:'2026-12-04T11:30:00Z',checks:Object.fromEntries(requiredChecks.map(k=>[k,'PASS']))});
const deployment = () => ({id:'dpl_ABC123',projectId:'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',readyState:'READY',target:'production',meta:{commit:'a'.repeat(40),sourceArchiveSha256:'b'.repeat(64),rollback:'dpl_OLD123'}});
const alias = () => ({deploymentId:'dpl_OLD123'});
test('complete fresh evidence permits only exact READY candidate',()=>assert.equal(verifyReleaseEvidence(evidence(),deployment(),alias(),now),true));
test('missing or failed mandatory checks block release',()=>{for(const value of [undefined,'FAIL','UNVERIFIED']){const e=evidence();e.checks.brokerOverview=value;assert.throws(()=>verifyReleaseEvidence(e,deployment(),alias(),now),/brokerOverview/)}});
test('stale evidence blocks release',()=>{const e=evidence();e.verifiedAtUTC='2026-12-04T10:00:00Z';assert.throws(()=>verifyReleaseEvidence(e,deployment(),alias(),now),/older than one hour/)});
test('wrong source, deployment, rollback and target block release',()=>{const cases=[[(e)=>e.sourceArchiveSha256='c'.repeat(64),/Source archive/],[(e)=>e.deploymentId='dpl_OTHER',/Deployment identity/],[(e)=>e.rollbackDeploymentId='dpl_OTHER',/Rollback metadata/],[(e,d)=>d.readyState='ERROR',/not READY/],[(e,d,a)=>a.deploymentId='dpl_OTHER',/LIVE changed/]];for(const [change,message] of cases){const e=evidence(),d=deployment(),a=alias();change(e,d,a);assert.throws(()=>verifyReleaseEvidence(e,d,a,now),message)}});

test('commit mismatch, wrong project and future-dated evidence block release',()=>{
 for(const mutate of [(e,d)=>d.meta.commit='c'.repeat(40),(e,d)=>d.projectId='other',(e)=>e.verifiedAtUTC='2026-12-05T12:00:00Z']){const e=evidence(),d=deployment();mutate(e,d);assert.throws(()=>verifyReleaseEvidence(e,d,alias(),now))}
});
const protection=()=>({enforce_admins:{enabled:true},required_pull_request_reviews:{required_approving_review_count:1},allow_force_pushes:{enabled:false},allow_deletions:{enabled:false},required_status_checks:{strict:true,contexts:[regressionContext,releaseContext]}});
const checks=()=>['deployment-alias'].map(blocks=>({blocks,targets:['production'],source:{kind:'git-provider',provider:'github',externalCheckName:releaseContext}}));
test('normal release aliasing needs an explicit Production evidence gate',()=>{assert.equal(verifyPlatformEnforcement(protection(),checks()),true);for(const c of [[],checks().map(x=>({...x,blocks:'none'})),checks().map(x=>({...x,targets:['preview']}))])assert.throws(()=>verifyPlatformEnforcement(protection(),c))});
test('missing branch protection or required evidence check fails closed',()=>{assert.throws(()=>verifyPlatformEnforcement(null,checks()));const p=protection();p.required_status_checks.contexts=[regressionContext];assert.throws(()=>verifyPlatformEnforcement(p,checks()));p.required_status_checks.contexts.push(releaseContext);p.enforce_admins.enabled=false;assert.throws(()=>verifyPlatformEnforcement(p,checks()))});

test('deployment-bound release checks reject missing, failed, pending, stale or mismatched results',()=>{
 const run={deploymentId:'dpl_ABC123',source:{kind:'git-provider',provider:'github',externalCheckName:releaseContext},status:'completed',conclusion:'succeeded',updatedAt:now};
 assert.equal(verifyDeploymentCheckRun([run],'dpl_ABC123',now),true);
 for(const runs of [[],[{...run,conclusion:'failed'}],[{...run,status:'queued'}],[{...run,updatedAt:now-3600001}],[{...run,deploymentId:'dpl_OTHER'}]])assert.throws(()=>verifyDeploymentCheckRun(runs,'dpl_ABC123',now));
});
