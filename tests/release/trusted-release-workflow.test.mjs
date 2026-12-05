import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyBundle,configurationSnapshot,verifyWorkflowTrust,repository,projectId} from '../../scripts/release/verify-deployment-evidence.mjs';
import {requiredChecks} from '../../scripts/release/deployment-safety.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function fixture(){
 const now=Date.now(),commit='a'.repeat(40),archive='b'.repeat(64);
 const snapshot=configurationSnapshot({id:'dpl_fixture',projectId,target:'production',createdAt:1,meta:{commit,sourceArchiveSha256:archive},env:['BROKER_REGISTRATION_ENABLED','BROKER_EMAIL_DELIVERY_ENABLED','BROKER_TEST_EMAIL_ENABLED','BROKER_KYC_KEY_VERSION','BROKER_KYC_ENCRYPTION_KEY','BROKER_AUTO_DELETE_ENABLED','MONGODB_URI','PAYLOAD_SECRET','CRON_SECRET']});
 const report=Buffer.from(JSON.stringify({commit,archiveSha256:archive,checks:Object.fromEntries(requiredChecks.map(key=>[key,'PASS']))}));
 const evidence={schemaVersion:1,repository,projectId,commit,sourceArchiveSha256:archive,assembledAtUTC:new Date(now-1000).toISOString(),validUntilUTC:new Date(now+60000).toISOString(),configurationSnapshotSha256:sha(JSON.stringify(snapshot)),configurationAttestation:{publicSettings:{BROKER_REGISTRATION_ENABLED:'1',BROKER_EMAIL_DELIVERY_ENABLED:'1',BROKER_TEST_EMAIL_ENABLED:'0',BROKER_KYC_KEY_VERSION:'v1',BROKER_AUTO_DELETE_ENABLED:'0'},secretVerification:'Previously approved immutable Production deployment; no plaintext secret export',reportSha256:sha(report)},manualProductionVerification:{count:10,result:'PASS',reportSha256:sha(report)},results:Object.fromEntries(requiredChecks.map(key=>[key,{result:'PASS',references:[{path:'release-evidence/fixture/report.json',sha256:sha(report),commit,archiveSha256:archive}]}]))};
 return {snapshot,evidence,report,now};
}
function check(f){const bytes=Buffer.from(JSON.stringify(f.evidence));return verifyBundle(bytes,sha(bytes),f.snapshot,f.now,()=>f.report)}
test('accepts exact reviewed configuration and content-bound reports',()=>assert.ok(check(fixture())));
test('rejects bundle digest or immutable configuration mismatch',()=>{const f=fixture();assert.throws(()=>verifyBundle(Buffer.from(JSON.stringify(f.evidence)),'0'.repeat(64),f.snapshot,f.now));f.snapshot.createdAt=2;assert.throws(()=>check(f));});
test('rejects stale, future or overlong validity',()=>{for(const kind of ['stale','future','long']){const f=fixture();if(kind==='stale')f.evidence.validUntilUTC=new Date(f.now-1).toISOString();if(kind==='future')f.evidence.assembledAtUTC=new Date(f.now+1).toISOString();if(kind==='long')f.evidence.validUntilUTC=new Date(f.now+7200000).toISOString();assert.throws(()=>check(f));}});
test('rejects failed, missing or mismatched verification',()=>{for(const change of [f=>delete f.evidence.results.exactSource,f=>f.evidence.results.exactSource.result='FAIL',f=>f.evidence.results.exactSource.references[0].commit='c'.repeat(40),f=>f.evidence.results.exactSource.references=[]]){const f=fixture();change(f);assert.throws(()=>check(f));}});
test('rejects altered report content and path traversal',()=>{const f=fixture();f.report=Buffer.from('{}');assert.throws(()=>check(f));const g=fixture();g.evidence.results.exactSource.references[0].path='../secret';assert.throws(()=>check(g));});
test('rejects auto deletion activation',()=>{const f=fixture();f.evidence.configurationAttestation.publicSettings.BROKER_AUTO_DELETE_ENABLED='1';assert.throws(()=>check(f));});
test('rejects untrusted branch, event, repository or missing credential',()=>{const env={GITHUB_REPOSITORY:repository,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/main',GITHUB_WORKFLOW_REF:repository+'/.github/workflows/release-verification.yml@refs/heads/main',GITHUB_SHA:'a'.repeat(40),VERCEL_RELEASE_READ_TOKEN:'test-placeholder',GH_TOKEN:'test-placeholder'};verifyWorkflowTrust(env);for(const key of Object.keys(env)){assert.throws(()=>verifyWorkflowTrust({...env,[key]:''}));}});
test('configuration snapshot contains names only, no secret values',()=>{const snapshot=configurationSnapshot({env:{BROKER_KYC_ENCRYPTION_KEY:'NEVER_EXPORT_THIS'}});assert.equal(JSON.stringify(snapshot).includes('NEVER_EXPORT_THIS'),false);});
