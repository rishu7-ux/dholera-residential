import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export const REQUIRED = Object.freeze([
  'exactLiveSource', 'reviewedDiff', 'testDatabaseIdentity', 'previewProtection',
  'typecheck', 'lint', 'build', 'regression', 'security', 'backupRestore',
  'rollbackReady', 'configuration', 'postDeployPlan',
]);

export function verifyEvidence(evidence, now = Date.now()) {
  assert.equal(evidence?.schemaVersion, 1);
  assert.match(evidence.liveDeploymentId ?? '', /^dpl_[A-Za-z0-9]+$/);
  assert.match(evidence.liveCommit ?? '', /^[a-f0-9]{40}$/);
  assert.match(evidence.candidateCommit ?? '', /^[a-f0-9]{40}$/);
  assert.match(evidence.sourceSha256 ?? '', /^[a-f0-9]{64}$/);
  assert.match(evidence.rollbackDeploymentId ?? '', /^dpl_[A-Za-z0-9]+$/);
  assert.notEqual(evidence.rollbackDeploymentId, evidence.liveDeploymentId);
  assert.equal(evidence.environment, 'production');
  assert.equal(evidence.testDatabaseIsProduction, false);
  assert.equal(evidence.productionDataChangedDuringTesting, false);
  assert.equal(evidence.ownerApproval?.candidateCommit, evidence.candidateCommit);
  assert.equal(evidence.ownerApproval?.deploymentId, evidence.candidateDeploymentId);
  assert.match(evidence.candidateDeploymentId ?? '', /^dpl_[A-Za-z0-9]+$/);
  const time = Date.parse(evidence.verifiedAt ?? '');
  assert.ok(Number.isFinite(time) && time <= now && now - time <= 60 * 60 * 1000, 'Evidence must be current');
  for (const key of REQUIRED) assert.equal(evidence.checks?.[key], 'PASS', `${key} is not PASS`);
  return { status: 'PASS', deploymentId: evidence.candidateDeploymentId };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  try {
    const path = process.argv[2];
    assert.ok(path, 'Evidence file required');
    const result = verifyEvidence(JSON.parse(readFileSync(path, 'utf8')));
    console.log(JSON.stringify(result));
  } catch {
    console.error('BLOCKED: deployment evidence invalid or incomplete');
    process.exitCode = 1;
  }
}
