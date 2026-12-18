# Broker protection and recovery preparation — 18 December 2026

This is an implementation and investigation checkpoint. Production recovery and LIVE promotion are not authorized and have not occurred.

## Evidence established

- Branch: `feat/broker-permanent-protection-20261218`.
- Starting source: `1779def6818c4661729a511e92ee985bc4c679f7`, the last locally recorded verified CRM LIVE source. Today's LIVE identity must still be verified through authorized Vercel access before release preparation is considered complete.
- That source scheduled `/api/crm/broker-retention` hourly. Its executor could delete invited records 48 hours after invitation expiry, in-progress records 48 hours after their last update, and registered records 48 hours after recorded termination. It required Production identity, an enable flag, an approved policy, and transaction-level eligibility checks. It was not an unconditional 48-hours-after-creation rule.
- Recorded release evidence on 16 December had automatic broker deletion OFF. This does not establish today's runtime configuration or prove the cause of any missing record.
- Automatic deletions emitted `broker-auto-deleted`; authorized manual deletions emitted `broker-deleted`. MongoDB TTL deletion would require separate index and historical evidence; absence of an application audit is not proof of a TTL deletion.
- Broker list queries do not require the assigned salesperson to be active. However, existing filter options came from new-assignment eligibility and omitted inactive staff. The candidate adds Super Admin historical filters from saved broker assignments while preserving invitation eligibility.
- No salesperson deactivation cascade deleting brokers was found in the inspected application code. Actual deployed configuration, Atlas triggers and external jobs remain unverified.

## Candidate changes

- Removed the hourly broker deletion schedule, cron endpoint, automatic executor, policy-driven broker deletion function and obsolete dry-run eligibility endpoint/tests.
- Preserved authenticated, authorized manual deletion, transaction safeguards, legal holds, linked-record handling and audit history.
- Preserved secure invitation expiry and renewal on the same existing broker. Link expiry is independent of record lifetime.
- Added fail-closed invitation protection if a broker or private-registration TTL index is discovered.
- Added an index inspection/migration script restricted to broker collections. Default execution is read-only; index removal requires the exact reviewed plan hash and explicit database identity. No Production index has been changed.
- Added a read-only inventory across every office, team and salesperson, with no active-account filter. No broker contact or private fields are printed.
- Added recovery decision preparation that blocks overwrites and duplicate Broker IDs/contacts, preserves source records, and separates manual deletions and unknown causes for review. It does not restore any record.
- Document ciphertext disposal under separately authorized manual retention is preserved; automatic broker record deletion is removed.

## Verification

| Check | Result |
|---|---|
| Focused policy, security, TTL, recovery conflict and historical staff-filter tests | PASS: 9 tests |
| Isolated TEST broker TTL index inspection | PASS: no TTL index found on broker collections |
| Aged invited, in-progress and registered synthetic records | PASS: six fixtures across two TEST offices; 49+ hours, 31 days and 366 days |
| New invitation creation, duplicate invitation rejection and expired renewal in place | PASS in isolated TEST |
| Original fixture Broker IDs and assignments preserved | PASS |
| Authorized manual deletion and transaction protections | PASS in isolated TEST for both offices |
| Exact-ID synthetic fixture cleanup | PASS |
| TypeScript | PASS |
| Full lint | PASS: zero errors, two existing Next navigation warnings |
| Final production build | BLOCKED after successful compilation and TypeScript: local deployment identity rejected during page-data collection |
| Production database, runtime settings, logs, deletion counts and backups | BLOCKED: authorized access unavailable |
| Real historical record recovery | PENDING: source backups and deletion evidence unavailable |
| Hosted persistence across deployment/restart and signed-in all-role UI verification | PENDING |

The aged-record fixtures validate current persistence and renewal with no TTL index; they do not simulate a year of elapsed runtime or prove the state of Production.

The production build compiles and completes its TypeScript phase, then the existing deployment identity guard rejects page-data collection in a local build without an authorized hosted TEST identity. Do not weaken or spoof that guard; finish the build in the authorized TEST deployment after access is restored.

## Production investigation access blocker

The saved Vercel CLI credential returns HTTP 403 `forbidden`, including outside the sandbox. Atlas CLI reports no authenticated account, service account or API key. Authorized CLI logins must be refreshed on this Mac. Credentials must not be sent in chat.

Because of this blocker, all requested Production counts are **unknown**, including invited/in-progress/registered missing counts, automatic/manual deletion counts, recoverable/unrecoverable counts and backup dates. No zero counts are inferred. This includes Noida, Ahmedabad, Gladiator, any other offices, and both specifically reported staff accounts (`mukesh.tailor@omanaprojects.com`, `Nakul@omanaprojects.com`). No recoverable source records have been prepared yet.

## Recovery procedure after access is available

1. Verify current LIVE deployment, source commit, rollback target, database host/name, cron definitions and automatic deletion configuration read-only. Preserve the current release identities. If an enabled automatic deletion process is found, report it as critical and request emergency containment approval before changing Production.
2. Run the read-only inventory, inspect all broker TTL indexes, audit events and available Vercel request/runtime logs. Inspect Atlas triggers and external scheduled jobs. Query reported staff case-insensitively and include inactive, disabled, hidden, legacy-role and missing-account assignments. Reconcile known Broker IDs and links before classifying missing data.
3. Inspect actual Atlas cluster tier, snapshot dates, PIT recovery window and permissions. Restore each useful recovery point into a separate temporary recovery target. Never restore a full backup over LIVE. Do not claim any historical period is recoverable beyond retained evidence.
4. Compare complete source BSON records against the current read-only inventory. Include broker-private records, documents, activities and lead references. Preserve original `_id`, Broker ID, dates, status, attribution, assignments and encrypted data/key references. Record source snapshot identity and checksums in a protected manifest. Keep customer details out of logs and Git.
5. Categorize each record as present, conflicting, missing with automatic deletion evidence, intentionally manually deleted, or unknown. Obtain review for manual/unknown deletions. Do not reconstruct private details from sparse activity events or infer a registered status.
6. Rehearse inserts into isolated TEST with duplicate and Broker ID constraints. Verify complete content, office/team assignments, linked leads, role visibility, drafts, original IDs and rollback of failed transactions. Keep a manifest of every inserted record.
7. Produce the office/team/salesperson report with known counts and source evidence. Obtain explicit approval for the exact Production restore manifest and any broker TTL migration.
8. Before approved Production recovery, create and verify a fresh backup and recheck concurrent-record conflicts. Insert missing records only; never overwrite existing records. Record recovery audit events. Reconnect existing customer lead references only through a separately reviewed plan where links were removed by an authorized deletion.
9. Verify actual restored counts and authorized visibility. Obtain separate release approval before promoting protection code. Rebase/reconcile with the verified current LIVE source to avoid rolling back unrelated completed features.

## Rollback

- Preserve the actual current LIVE and rollback deployments once verified. The last locally recorded CRM release is `dpl_HpLMcUB6bFWSVDcxHDy6AUKrzbKA`; its recorded rollback is `dpl_GJFtfiRxFk5Yn344Hjx2KHdSNaVb`. These are historical references, not a claim about today's aliases.
- Code rollback must not re-enable the obsolete broker cron or deletion configuration. Verify that constraint before using any older deployment.
- Do not recreate broker TTL indexes as a rollback step: doing so could delete retained records.
- Recovery rollback requires a separately approved exact manifest and unchanged-record checks. Never bulk-delete or restore the entire Production database. A recovery error should first be contained and reviewed against the pre-recovery backup.

LIVE CRM, Production records/settings, Meta integration, authentication, firewall, websites and CMS have not been modified by this task.
