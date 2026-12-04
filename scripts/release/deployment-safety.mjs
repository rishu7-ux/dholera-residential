import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

export const requiredChecks = Object.freeze([
  'exactSource', 'hostedBuild', 'productionDatabaseGuard',
  'brokerSettings', 'automaticDeletionOff', 'brokerOverview',
  'brokerLists', 'invitedBy', 'registeredBrokerOptions',
  'noidaRoleScope', 'ahmedabadRoleScope', 'essentialRoutes',
]);

/** A missing, stale, mismatched or failed check is never interpreted as success. */
export function verifyReleaseEvidence(evidence, deployment, alias, now = Date.now()) {
  assert.match(evidence?.deploymentId || '', /^dpl_[A-Za-z0-9]+$/);
  assert.equal(evidence.deploymentId, deployment?.id, 'Deployment identity mismatch');
  assert.equal(deployment.readyState, 'READY', 'Deployment is not READY');
  assert.equal(deployment.target, 'production', 'Deployment is not Production-configured');
  assert.match(evidence.commit || '', /^[a-f0-9]{40}$/);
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
  if (mode === 'promote') {
    await api(`/v10/projects/${projectId}/promote/${evidence.deploymentId}`, 'POST');
    const updated = await api('/v4/aliases/dholeraresidentialplot.com');
    assert.equal(updated.deploymentId || updated.deployment?.id, evidence.deploymentId, 'Promotion did not update LIVE alias');
  }
  console.log(JSON.stringify({status: 'PASS', mode, deploymentId: evidence.deploymentId, requiredChecks: requiredChecks.length}));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {console.error('RELEASE BLOCKED:', error.message); process.exitCode = 1;});
}
