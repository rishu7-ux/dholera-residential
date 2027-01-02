import assert from 'node:assert/strict';
import test from 'node:test';
import { REQUIRED, verifyEvidence } from '../../scripts/release/verify-evidence.mjs';

const now = Date.parse('2027-01-02T10:00:00Z');
const sha = 'a'.repeat(40);
function good() {
  return {
    schemaVersion: 1, environment: 'production', liveDeploymentId: 'dpl_live123',
    liveCommit: 'b'.repeat(40), candidateDeploymentId: 'dpl_candidate123',
    candidateCommit: sha, sourceSha256: 'c'.repeat(64),
    rollbackDeploymentId: 'dpl_rollback123', verifiedAt: new Date(now).toISOString(),
    testDatabaseIsProduction: false, productionDataChangedDuringTesting: false,
    ownerApproval: { candidateCommit: sha, deploymentId: 'dpl_candidate123' },
    checks: Object.fromEntries(REQUIRED.map(key => [key, 'PASS'])),
  };
}

test('complete current deployment-bound evidence passes', () => {
  assert.deepEqual(verifyEvidence(good(), now), { status: 'PASS', deploymentId: 'dpl_candidate123' });
});
test('every missing or failed required check blocks', () => {
  for (const key of REQUIRED) {
    for (const value of [undefined, 'FAIL', 'BLOCKED']) {
      const evidence = good();
      evidence.checks[key] = value;
      assert.throws(() => verifyEvidence(evidence, now), key);
    }
  }
});
test('stale, future, or absent evidence blocks', () => {
  for (const verifiedAt of [undefined, new Date(now - 61 * 60_000).toISOString(), new Date(now + 1).toISOString()]) {
    assert.throws(() => verifyEvidence({ ...good(), verifiedAt }, now));
  }
});
test('source, deployment, approval, and rollback mismatch block', () => {
  for (const change of [
    { candidateCommit: 'short' },
    { sourceSha256: 'short' },
    { rollbackDeploymentId: 'dpl_live123' },
    { candidateDeploymentId: 'dpl_other' },
    { ownerApproval: null },
    { testDatabaseIsProduction: true },
    { productionDataChangedDuringTesting: true },
    { environment: 'preview' },
  ]) assert.throws(() => verifyEvidence({ ...good(), ...change }, now));
});
