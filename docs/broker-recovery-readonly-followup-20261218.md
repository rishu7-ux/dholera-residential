# Broker recovery: authenticated read-only follow-up

Verified on 18 December 2026. Implementation under review: `7698f48d94265f4b8bd936fd885815f5beaa7573`, branch `feat/broker-permanent-protection-20261218`.

## LIVE identity

- Vercel Production alias and project target both resolve to `dpl_HpLMcUB6bFWSVDcxHDy6AUKrzbKA`, state READY, source `1779def6818c4661729a511e92ee985bc4c679f7`.
- Existing rollback `dpl_GJFtfiRxFk5Yn344Hjx2KHdSNaVb` is READY.
- The candidate therefore starts from the exact current LIVE CRM source. No rebase is needed based on this observation.
- Atlas project `6a908f36eff9cbd0a979d351`, authenticated profile `noida-review`, contains the `dholera` M0 cluster (`6a908fcf4cdd93b7c42b0196`), SRV host `dholera.wfgzru7.mongodb.net`.
- The LIVE application guards require the Production database `test` on that host. A fresh authenticated database connection and runtime logical-database verification remain pending; Atlas management metadata alone does not establish those data-plane facts.

## Backup and history results

| Evidence | Exact result |
|---|---|
| Current cluster backup metadata | `backupEnabled: false` |
| Point-in-time recovery metadata | `pitEnabled: false` |
| Retained cloud snapshots | 0 |
| Backup restore jobs | 0 |
| Backup schedule | HTTP 404 `BACKUP_CONFIG_NOT_FOUND` |
| Clusters including deleted clusters with retained backups | 1: current `dholera`; no additional retained cluster returned |
| Atlas project events from project creation through the query date | 255 events; earliest 27 August 2026; no returned backup/snapshot/restore event |
| Local artifacts searched for broker BSON dumps, snapshots or exports | No historical broker data backup found in the searched project artifacts; key-encryption envelopes are not broker data backups |

No snapshot was available to restore into a temporary recovery database. No restore job was started. No billable backup subscription or tier change was enabled.

Atlas project events describe management operations; they do not establish customer document deletion history. M0 has no downloadable MongoDB database logs according to the current Atlas documentation. This limits historical forensic evidence; it does not prove that a broker is unrecoverable from every possible external export.

Sources: [Atlas database logs](https://www.mongodb.com/docs/atlas/mongodb-logs/), [Free cluster backups](https://www.mongodb.com/docs/atlas/backup/cloud-backup/free-cluster-backup/). Free-cluster backup availability must be checked on the actual cluster; no general claim that all M0 clusters lack backup options is made here.

## Automatic deletion evidence

The current LIVE deployment still contains the hourly `/api/crm/broker-retention` cron. Its first source implementation appears in commit `771917a` on 3 December 2026. The exact current deployment's release record supplied automatic deletion OFF.

Read-only Vercel invocation queries returned **24 calls in the 24-hour interval 17 December 08:56:26 UTC to 18 December 08:56:26 UTC, all HTTP 503**. The source can return 503 for either a disabled policy or an unavailable execution, so HTTP status alone cannot prove whether any broker was deleted. No successful cleanup invocation or deletion count was established. The 31-day runtime-log query returned zero matching runtime entries; this endpoint does not log its result body. A 31-day function-invocation query timed out, and the bounded 24-hour query completed. Do not claim the entire lifetime of cleanup was verified from these logs.

The removal candidate deletes the scheduler entry, endpoint and policy executor for every broker status. Expired invitation links remain invalid while broker records remain stored. Authenticated manual deletion remains available under its existing policy. The current LIVE deployment has not been changed; permanent removal is effective only after separately approved promotion.

## Protected TEST Preview

- Deployment: `dpl_C88oqRAbftckKCEQjgRrkrg6tiVL`, READY.
- Source: `7698f48d94265f4b8bd936fd885815f5beaa7573`.
- Source archive SHA-256: `ce4270f46f307021ab58d1de8f4b915df0c34cd766712765583252f94fe82764`.
- Preview: https://dholera-residential-g5pfp6w6j-rishu7-uxs-projects.vercel.app
- Noida dashboard: https://dholera-residential-g5pfp6w6j-rishu7-uxs-projects.vercel.app/admin/crm-dashboard?office=noida
- Ahmedabad dashboard: https://dholera-residential-g5pfp6w6j-rishu7-uxs-projects.vercel.app/admin/crm-dashboard?office=ahmedabad
- Isolated database: `cluster0.zshxfui.mongodb.net/omana-phase5-crm-stage-20261017a`; outbound delivery and Meta ingestion flags disabled for this Preview.
- Existing Vercel protection preserved: `all_except_custom_domains`; unauthenticated Preview access redirects to protection. No bypass key or authentication setting was created or changed. Automated route checks used an existing authorized automation bypass; CRM authentication was still required.

| Hosted check | Result |
|---|---|
| Exact candidate build | PASS, READY |
| Unauthenticated CRM broker API | PASS: 401 |
| Unauthenticated historical filter API | PASS: 401 |
| Retired cleanup endpoint and dry-run endpoint | PASS: both 404 |
| Signed-in invitation creation and MongoDB persistence | PASS in two synthetic office scopes |
| Duplicate invitation handling | PASS: existing record reused/rejected; one broker record |
| Inactive salesperson filter and administrative visibility | PASS |
| Expired invitation record aged 366 days remains visible | PASS |
| Team Leader team visibility and foreign-office exclusion | PASS |
| Team Leader and salesperson denial on Super Admin historical-filter endpoint | PASS: 403 |
| Synthetic fixture cleanup | Completed by recorded exact IDs |
| Human visual/dashboard verification | PENDING; no Computer Use performed |

The hosted checks used temporary synthetic offices, teams and users so the existing one-team-per-office constraint and real Noida/Ahmedabad TEST teams were preserved. They validate the same scope logic; they do not certify the correctness of every existing staff assignment. Previously completed two-office persistence and manual deletion checks were not repeated.

## Counts and remaining access blocker

| Requested count | Current verified result |
|---|---|
| Snapshot-based recoverable broker records | No available snapshot source; no records prepared from snapshots |
| Prepared historical recoveries | 0 |
| Production records restored | 0 |
| Existing/missing invited, in-progress and registered counts by office/person | UNKNOWN: database read credential required |
| Confirmed automatically deleted / intentionally manually deleted counts | UNKNOWN: application audit query required |
| Total recoverable / unrecoverable across all sources | UNKNOWN |
| Production broker TTL indexes | UNKNOWN: database `listIndexes` access required |

Vercel and Atlas authentication now work. However, Vercel reports the Production `MONGODB_URI` as a Sensitive variable with its value withheld. Atlas CLI login does not provide the database user's password. The attempted inventory stopped before connecting; no Production data was read or written by that script.

Required next input: the service/account name of an existing Mac Keychain item containing an authorized read-only Production URI, or a newly stored read-only URI. Do not send a connection string or password in chat. Once available, continue the prepared inventory across all offices, every salesperson including inactive/disabled/hidden and missing accounts, all statuses, deletion audits, orphan private/document records and linked leads. Include both reported accounts case-insensitively.

Follow the original recovery procedure after data access: classify evidence, preserve original BSON/IDs/assignments/history, separate manual and unknown deletions, detect conflicts and rehearse the exact recovery manifest in isolated TEST. No Production restoration, index migration, configuration change, main merge or LIVE promotion is authorized by this checkpoint.
