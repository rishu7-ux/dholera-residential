import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {requiredChecks, verifyReleaseEvidence, releaseContext, regressionContext} from './deployment-safety.mjs';
export const projectId='prj_BaMZLgjsftAewYTezNLEV0zG5v7A';
export const teamId='team_AhEqH0YD4TUEsY1bwgLq00Mg';
export const repository='rishu7-ux/dholera-residential';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function configurationSnapshot(deployment){
 const names=value=>(Array.isArray(value)?value.map(x=>typeof x==='string'?x:x.key):Object.keys(value||{})).filter(Boolean).sort();
 return {deploymentId:deployment.id,projectId:deployment.projectId,target:deployment.target,createdAt:deployment.createdAt,
   commit:deployment.meta?.commit,archive:deployment.meta?.sourceArchiveSha256,environmentNames:names(deployment.env),buildEnvironmentNames:names(deployment.build?.env)};
}
export function verifyBundle(bytes,expectedDigest,snapshot,now=Date.now(),readReference=path=>readFileSync(path)){
 assert.match(expectedDigest,/^[a-f0-9]{64}$/);assert.equal(digest(bytes),expectedDigest,'Reviewed evidence digest mismatch');
 const evidence=JSON.parse(bytes);assert.equal(evidence.schemaVersion,1);assert.equal(evidence.repository,repository);assert.equal(evidence.projectId,projectId);
 const issued=Date.parse(evidence.assembledAtUTC),expires=Date.parse(evidence.validUntilUTC);
 assert.ok(Number.isFinite(issued)&&issued<=now&&Number.isFinite(expires)&&expires>now&&expires-issued<=3600000,'Evidence bundle is stale or invalid');
 assert.equal(digest(JSON.stringify(snapshot)),evidence.configurationSnapshotSha256,'Immutable deployment configuration snapshot mismatch');
 for(const field of ['BROKER_REGISTRATION_ENABLED','BROKER_EMAIL_DELIVERY_ENABLED','BROKER_TEST_EMAIL_ENABLED','BROKER_KYC_KEY_VERSION','BROKER_KYC_ENCRYPTION_KEY','BROKER_AUTO_DELETE_ENABLED','MONGODB_URI','PAYLOAD_SECRET','CRON_SECRET'])assert.ok(snapshot.environmentNames.includes(field),`Required configuration missing: ${field}`);
 assert.deepEqual(evidence.configurationAttestation.publicSettings,{BROKER_REGISTRATION_ENABLED:'1',BROKER_EMAIL_DELIVERY_ENABLED:'1',BROKER_TEST_EMAIL_ENABLED:'0',BROKER_KYC_KEY_VERSION:'v1',BROKER_AUTO_DELETE_ENABLED:'0'});
 assert.equal(evidence.configurationAttestation.secretVerification,'Previously approved immutable Production deployment; no plaintext secret export');
 assert.equal(evidence.manualProductionVerification.count,10);assert.equal(evidence.manualProductionVerification.result,'PASS');
 assert.match(evidence.configurationAttestation.reportSha256,/^[a-f0-9]{64}$/);
 for(const key of requiredChecks){const result=evidence.results[key];assert.equal(result?.result,'PASS',`Accepted verification missing: ${key}`);assert.ok(result.references?.length,`Evidence provenance missing: ${key}`);for(const ref of result.references){assert.match(ref.sha256,/^[a-f0-9]{64}$/);assert.match(ref.path,/^release-evidence\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.json$/);const reportBytes=readReference(ref.path);assert.equal(digest(reportBytes),ref.sha256,'Verification report content mismatch');const report=JSON.parse(reportBytes);assert.equal(report.commit,evidence.commit);assert.equal(report.archiveSha256,evidence.sourceArchiveSha256);assert.equal(report.checks?.[key],'PASS','Referenced report does not verify this check');assert.equal(ref.commit,evidence.commit,'Verification source commit mismatch');assert.equal(ref.archiveSha256,evidence.sourceArchiveSha256,'Verification source archive mismatch');}}
 assert.ok(evidence.results.brokerSettings.references.some(ref=>ref.sha256===evidence.configurationAttestation.reportSha256),'Configuration attestation report is not content bound');
 for(const key of ['noidaRoleScope','ahmedabadRoleScope'])assert.ok(evidence.results[key].references.some(ref=>ref.sha256===evidence.manualProductionVerification.reportSha256),'Manual acceptance report is not content bound');
 return evidence;
}
export function verifyWorkflowTrust(env){
 assert.equal(env.GITHUB_REPOSITORY,repository);assert.equal(env.GITHUB_EVENT_NAME,'workflow_dispatch');assert.equal(env.GITHUB_REF,'refs/heads/main');
 assert.equal(env.GITHUB_WORKFLOW_REF,`${repository}/.github/workflows/release-verification.yml@refs/heads/main`,'Only reviewed default-branch workflow may issue release evidence');
 assert.match(env.GITHUB_SHA||'',/^[a-f0-9]{40}$/);assert.ok(env.VERCEL_RELEASE_READ_TOKEN,'Protected Vercel API read credential missing');assert.ok(env.GH_TOKEN,'GitHub workflow token missing');
}
export async function main(env=process.env){
 verifyWorkflowTrust(env);const [id,expectedDigest,publish='false']=process.argv.slice(2);assert.match(id||'',/^dpl_[A-Za-z0-9]+$/);assert.ok(['true','false'].includes(publish));
 const bytes=readFileSync(`release-evidence/${id}.json`);const candidate=JSON.parse(bytes);assert.equal(candidate.deploymentId,id);assert.ok(Number.isSafeInteger(candidate.integrationPullRequest)&&candidate.integrationPullRequest>0,'Reviewed integration PR required');
 async function vc(path){const url=new URL(path,'https://api.vercel.com');url.searchParams.set('teamId',teamId);const r=await fetch(url,{headers:{Authorization:'Bearer '+env.VERCEL_RELEASE_READ_TOKEN},signal:AbortSignal.timeout(30000)});assert.ok(r.ok,`Vercel read HTTP ${r.status}`);return r.json()}
 async function gh(path,method='GET',body){const r=await fetch('https://api.github.com/repos/'+repository+path,{method,headers:{Authorization:'Bearer '+env.GH_TOKEN,Accept:'application/vnd.github+json','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});assert.ok(r.ok,`GitHub ${method} HTTP ${r.status}`);return r.json()}
 assert.equal(digest(bytes),expectedDigest,'Reviewed digest mismatch');assert.match(candidate.commit||'',/^[a-f0-9]{40}$/);
 const publishStatus=(state,description)=>gh('/statuses/'+candidate.commit,'POST',{state,context:releaseContext,description,target_url:`https://github.com/${repository}/actions/runs/${env.GITHUB_RUN_ID}`});
 if(publish==='true')await publishStatus('pending','Verifying exact deployment '+id);
 try {
 const [deployment,alias,rollback,checks,protection,environment,pr]=await Promise.all([vc('/v13/deployments/'+id),vc('/v4/aliases/dholeraresidentialplot.com'),vc('/v13/deployments/'+candidate.rollbackDeploymentId),vc('/v2/projects/'+projectId+'/checks'),gh('/branches/main'),gh('/environments/omana-release-verification'),gh('/pulls/'+Number(candidate.integrationPullRequest))]);
 assert.equal(pr.merged,true,'Safety integration PR is not merged');assert.equal(pr.base.ref,'main');
 assert.equal(env.GITHUB_ACTOR,'rishu7-ux','Repository owner must dispatch release verification');
 assert.equal(env.OWNER_APPROVAL,id+':'+expectedDigest,'Explicit deployment/evidence owner approval missing');
 assert.equal(protection.protected,true,'Main must remain protected');
 assert.equal(protection.protection?.required_status_checks?.enforcement_level,'everyone','Regression protection must apply to administrators');
 const contexts=protection.protection.required_status_checks.contexts;assert.ok(contexts.includes(regressionContext),'Mandatory regression gate missing');
 const reviews=environment.protection_rules?.find(r=>r.type==='required_reviewers');
 assert.ok(reviews?.reviewers?.some(r=>r.type==='User'&&r.reviewer.login==='rishu7-ux'),'Owner environment approval required');
 assert.equal(environment.can_admins_bypass,false,'Environment approval bypass must be disabled');
 const regression=await gh('/commits/'+pr.head.sha+'/check-runs?per_page=100');
 const runs=regression.check_runs.filter(r=>r.name===regressionContext&&r.app?.slug==='github-actions').sort((a,b)=>b.id-a.id);
 assert.ok(runs.length&&runs[0].head_sha===pr.head.sha&&runs[0].status==='completed'&&runs[0].conclusion==='success','Exact integration regression check must pass');
 assert.ok(checks.checks?.some(c=>c.blocks==='deployment-alias'&&c.targets?.includes('production')&&c.source?.externalCheckName===releaseContext),'Native release gate missing');
 assert.equal(rollback.readyState,'READY');const runState=await vc('/v2/deployments/'+id+'/check-runs');assert.ok(runState.runs?.some(r=>r.deploymentId===id&&r.source?.kind==='git-provider'&&r.source?.provider==='github'&&r.source?.externalCheckName===releaseContext),'Deployment-bound Vercel release check missing');
 const evidence=verifyBundle(bytes,expectedDigest,configurationSnapshot(deployment));
 verifyReleaseEvidence({...evidence,verifiedAtUTC:new Date().toISOString(),checks:Object.fromEntries(requiredChecks.map(key=>[key,evidence.results[key].result]))},deployment,alias);
 // The new timestamp records genuine API revalidation, never retimes historical tests.
 const archive=execFileSync('git',['archive','--format=tar',evidence.commit],{maxBuffer:150*1024*1024});assert.equal(digest(archive),evidence.sourceArchiveSha256,'Sealed archive mismatch');
 const files=await vc('/v6/deployments/'+id+'/files');const manifest={};function walk(entry,parent=''){const path=parent?parent+'/'+entry.name:entry.name;if(entry.type==='directory')entry.children.forEach(x=>walk(x,path));else manifest[path]=entry.uid}const src=files.find(x=>x.name==='src');assert.ok(src);src.children.forEach(x=>walk(x));
 const expected={};for(const file of execFileSync('git',['ls-tree','-r','-z','--name-only',evidence.commit],{encoding:'utf8'}).split('\0').filter(Boolean))expected[file]=createHash('sha1').update(execFileSync('git',['show',evidence.commit+':'+file],{maxBuffer:50*1024*1024})).digest('hex');assert.deepEqual(manifest,expected,'Hosted source mismatch');
 const result={status:'PASS',deploymentId:id,commit:evidence.commit,evidenceSha256:expectedDigest,configurationSnapshotSha256:evidence.configurationSnapshotSha256,verifiedAtUTC:new Date().toISOString(),historicalVerificationReused:true,published:false,promotionRequested:false};
 if(publish==='true'){
   // Publishing success may permit Vercel aliasing. This input requires separate LIVE authorization and environment approval.
   await gh('/statuses/'+evidence.commit,'POST',{state:'success',context:releaseContext,description:'Verified exact deployment '+id,target_url:`https://github.com/${repository}/actions/runs/${env.GITHUB_RUN_ID}`});result.published=true;
 }
 console.log(JSON.stringify(result));return result;
 }catch(error){if(publish==='true')await publishStatus('failure','Deployment-bound verification failed; promotion blocked');throw error}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('RELEASE BLOCKED: trusted evidence, independent approvals, configuration or deployment verification failed. No release success was issued.');process.exitCode=1});
