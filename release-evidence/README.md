# Reviewed release evidence — integration pending

No release approval is issued by validator unit tests. No candidate evidence JSON is committed as PASS in this integration PR.

The existing accepted candidate is commit `50d59126e252d366ca627688421f972723263c24`, deployment `dpl_3tNXwnfCip311HQJVHoxChsmS3xt`, archive SHA-256 `4c31f882b74d048ffc9d957cc501a34f03abe90242652192374d17efac73eff6`. Healthy LIVE/rollback is `dpl_4R8c8icHycv63sbt4VGnBLT6cX8Y`. Existing application tests and the user's ten authenticated staged checks remain accepted; do not rerun them solely for workflow integration.

Before dispatch, merge the reviewed safety integration through protected PR review, configure `omana-release-verification` with independent required reviewers and self-review prevention, and supply its protected `VERCEL_RELEASE_READ_TOKEN` secret. Never copy credentials into repository files. Use only a credential authorized for reading existing Vercel deployment metadata. No Production environment changes are required.

A separately reviewed `release-evidence/<deployment_id>.json` binds schemaVersion 1, repository/project, full commit, deploymentId, sourceArchiveSha256, rollbackDeploymentId, integrationPullRequest, assembledAtUTC, validUntilUTC (maximum one hour), configurationSnapshotSha256, configurationAttestation and manualProductionVerification. Every required check has PASS plus content-hashed report references under `release-evidence/<safe-directory>/<safe-name>.json`. Reports identify commit, archiveSha256 and checks. Preserve original report hashes, dates and manual-confirmation provenance in reviewed sanitized reports; do not fabricate results or retime historical tests. The assembly window is distinct from historical test timestamps.

Configuration snapshots contain deployment identity and environment variable names only. Secret continuity relies on the previously approved immutable deployment and explicit reviewed attestation, not a claim that plaintext secrets were independently fetched. Required public settings are broker registration=1, email=1, test email=0, key version=v1, automatic deletion=0. Configuration report SHA-256 and the ten-check manual acceptance must be reviewed. Do not publish customer data or credentials in reports.

The verifier also reads live platform protections, immutable deployment source, current alias and rollback readiness. It rejects absent/mismatched report files, digest failures, stale evidence, unreviewed integration, missing protected environment, missing credentials or missing native Vercel check. It does not execute application code or access MongoDB.

Dispatch on main only, default `publish_release_result=false`. This verifies without issuing a release-success status. Publishing success requires separate LIVE authorization and protected environment approval, because Vercel may alias automatically. A publishing run first sets pending and sets failure on verification errors; it never force-promotes. Native deployment-bound completion must then be verified through Vercel before declaring release readiness. Owner/admin bypass capabilities remain a documented platform limitation and must never be used.

## Unresolved bootstrap dependency

Main currently requires the genuine production release-evidence context on every PR head, including this workflow-only PR. The app deployment is bound to a different commit. Unit tests cannot truthfully issue that release result on this PR. An independently reviewed, authorized protection design must resolve that circular dependency without substituting fake evidence or using an administrative merge bypass. This PR must remain unmerged until a compliant process is agreed. Integration is not complete while this remains pending.
