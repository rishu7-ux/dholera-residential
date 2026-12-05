import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

export const requiredChecks = Object.freeze([
  'exactSource', 'hostedBuild', 'productionDatabaseGuard',
  'brokerSettings', 'automaticDeletionOff', 'brokerOverview',
  'brokerLists', 'invitedBy', 'registeredBrokerOptions',
  'noidaRoleScope', 'ahmedabadRoleScope', 'essentialRoutes',
  'individualRoleScope', 'dynamicOfficeScope', 'globalDistribution',
]);

export const releaseContext = 'omana-production-release-evidence';
export const regressionContext = 'omana-deployment-gate-regression';

/** A missing, stale, mismatched or failed check is never interpreted as success. */
export function verifyReleaseEvidence(evidence, deployment, alias, now = Date.now()) {
  assert.match(evidence?.deploymentId || '', /^dpl_[A-Za-z0-9]+$/);
  assert.equal(evidence.deploymentId, deployment?.id, 'Deployment identity mismatch');
  assert.equal(deployment.readyState, 'READY', 'Deployment is not READY');
  assert.equal(deployment.target, 'production', 'Deployment is not Production-configured');
  assert.equal(deployment.projectId, 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A', 'Wrong Vercel project');
  assert.match(evidence.commit || '', /^[a-f0-9]{40}$/);
  assert.equal(deployment.meta?.commit, evidence.commit, 'Deployment commit mismatch');
  assert.match(evidence.sourceArchiveSha256 || '', /^[a-f0-9]{64}$/);
  assert.equal(deployment.meta?.sourceArchiveSha256, evidence.sourceArchiveSha256, 'Source archive mismatch');
  assert.equal(deployment.meta?.rollback, evidence.rollbackDeploymentId, 'Rollback metadata mismatch');
  assert.equal(alias?.deploymentId || alias?.deployment?.id, evidence.rollbackDeploymentId, 'LIVE changed since verification');
  const time = Date.parse(evidence.verifiedAtUTC || '');
  assert.ok(Number.isFinite(time) && time <= now && now - time <= 60 * 60 * 1000, 'Release evidence is missing or older than one hour');
  for (const check of requiredChecks) {
    assert.equal(evidence.checks?.[check], 'PASS', `Mandatory regression check ${check} is not PASS`);
  }
  return true;
}

/** Configuration checks are independent of passing regression unit tests. */
export function verifyPlatformEnforcement(protection, checks) {
  assert.equal(protection?.enforce_admins?.enabled, true, 'Main protection must apply to administrators');
  assert.ok(protection.required_pull_request_reviews, 'Main requires pull requests');
  assert.equal(protection.allow_force_pushes?.enabled, false, 'Force pushes must be disabled');
  assert.equal(protection.allow_deletions?.enabled, false, 'Main deletion must be disabled');
  assert.equal(protection.required_status_checks?.strict, true, 'Up-to-date required checks missing');
  for (const context of [regressionContext, releaseContext]) {
    assert.ok(protection.required_status_checks.contexts.includes(context), `Required GitHub check missing: ${context}`);
  }
  for (const blocks of ['deployment-alias']) {
    assert.ok(checks?.some(check => check.blocks === blocks && check.targets?.includes('production') &&
      check.source?.kind === 'git-provider' && check.source.provider === 'github' &&
      check.source.externalCheckName === releaseContext), `Vercel ${blocks} gate missing`);
  }
  return true;
}

export function verifyDeploymentCheckRun(runs, deploymentId, now = Date.now()) {
  const run = runs?.find(item => item.deploymentId === deploymentId && item.source?.kind === 'git-provider' && item.source.provider === 'github' && item.source.externalCheckName === releaseContext);
  assert.ok(run, 'Required deployment-bound release check missing');
  assert.equal(run.status, 'completed', 'Release check is not complete');
  assert.equal(run.conclusion, 'succeeded', 'Release check has not succeeded');
  assert.ok(Number.isFinite(run.updatedAt) && run.updatedAt <= now && now - run.updatedAt <= 60 * 60 * 1000, 'Release check is stale');
  return true;
}

async function main() {
  const [, , mode, evidencePath] = process.argv;
  assert.ok(['verify', 'promote'].includes(mode), 'Use verify or promote');
  assert.ok(evidencePath, 'A reviewed evidence JSON path is required');
  const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'));
  const {projectId, orgId} = JSON.parse(readFileSync('.vercel/project.json', 'utf8'));
  const {token} = JSON.parse(readFileSync(join(homedir(), 'Library/Application Support/com.vercel.cli/auth.json'), 'utf8'));
  async function api(path, method = 'GET') {
    const url = new URL(path, 'https://api.vercel.com');
    url.searchParams.set('teamId', orgId);
    const response = await fetch(url, {
      method, headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
      ...(method === 'POST' ? {body: '{}'} : {}), signal: AbortSignal.timeout(30000),
    });
    assert.ok(response.ok, `Vercel ${method} failed: HTTP ${response.status}`);
    const body = await response.text();
    return body ? JSON.parse(body) : {};
  }
  const [deployment, alias] = await Promise.all([
    api('/v13/deployments/' + evidence.deploymentId),
    api('/v4/aliases/dholeraresidentialplot.com'),
  ]);
  assert.equal(deployment.projectId, projectId, 'Wrong Vercel project');
  verifyReleaseEvidence(evidence, deployment, alias);
  const credential = spawnSync('git', ['credential', 'fill'], {input:'protocol=https\nhost=github.com\n\n',encoding:'utf8',timeout:20000,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}});
  assert.equal(credential.status,0,'GitHub enforcement cannot be verified');
  const values=Object.fromEntries(credential.stdout.trim().split('\n').map(line=>{const index=line.indexOf('=');return [line.slice(0,index),line.slice(index+1)]}));
  const protectionResponse=await fetch('https://api.github.com/repos/rishu7-ux/dholera-residential/branches/main/protection',{
    headers:{Authorization:'Basic '+Buffer.from(values.username+':'+values.password).toString('base64'),Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(30000)});
  assert.ok(protectionResponse.ok,'GitHub main enforcement is unavailable');
  const projectChecks=await api('/v2/projects/'+projectId+'/checks');
  verifyPlatformEnforcement(await protectionResponse.json(),projectChecks.checks);
  const runState=await api(`/v2/deployments/${deployment.id}/check-runs`);
  verifyDeploymentCheckRun(runState.runs,deployment.id);

  if (mode === 'promote') {
    // This command may not be used as a shortcut around platform enforcement.
    throw new Error('Promotion disabled in this safety-only implementation. Re-evaluate platform enforcement and obtain separate LIVE approval.');
  }
  console.log(JSON.stringify({status: 'PASS', mode, deploymentId: evidence.deploymentId, requiredChecks: requiredChecks.length}));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {console.error('RELEASE BLOCKED:', error.message); process.exitCode = 1;});
}
