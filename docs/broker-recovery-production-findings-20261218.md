# Production broker recovery findings — 18 December 2026

## Verified access and scope

The dedicated Keychain credential authenticated to `dholera.wfgzru7.mongodb.net/test` with exactly `read` on `test`. No write operation was attempted against Production. LIVE remains `dpl_HpLMcUB6bFWSVDcxHDy6AUKrzbKA`, source `1779def`; rollback `dpl_GJFtfiRxFk5Yn344Hjx2KHdSNaVb` remains READY.

Queries included all offices, all user records regardless of activity, every stored broker status, the complete retained broker activity collection, both private-registration collection spellings, documents, former broker references in customer leads, and lead-unlink audit history. There are 20 current user accounts: 16 salespersons, three Team Leaders and one Super Admin. None currently has `active:false`. Two existing brokers reference user accounts that no longer exist.

## Root cause established for the known missing records

There are **37 distinct broker IDs in retained lifecycle history: 12 still exist and 25 are absent**. Every absent ID has a `broker-deleted` audit event with `mode:manual-immediate` and `actorRole:super-admin`. There are **zero `broker-auto-deleted` events**. No broker-related collection has a TTL index now.

Thus, the available evidence attributes these 25 deletions to the guarded manual deletion workflow. It does not attribute them to the 48-hour scheduler, invitation expiry, salesperson deactivation or a current TTL index. Ten registered deletions also retain the explicit junk/fake/test classification event required by the manual policy. This is recorded classification, not an independent assessment of whether the underlying relationship was genuinely junk. Manual deletions require review before any restoration is proposed.

Deletion counts by UTC date: 2026-12-04: 10; 2026-12-07: 2; 2026-12-08: 1; 2026-12-11: 1; 2026-12-15: 11.

Retained history begins 2 December 2026. Counts are exact for the surviving records and audit evidence; unlogged records predating or absent from that evidence cannot be counted. Zero automatic-deletion evidence does not establish that no unlogged deletion ever occurred.

## Office breakdown

Names below are the current Production office names. Earlier release documents used Noida/Ahmedabad terminology for the stable office identities; no office names or assignments were changed by this task.

| Office | Existing invited | Existing in progress | Existing registered | Missing invited | Missing in progress | Missing registered |
|---|---:|---:|---:|---:|---:|---:|
| Gladiator | 2 | 2 | 1 | 9 | 5 | 10 |
| Titans | 2 | 0 | 1 | 0 | 1 | 0 |
| Royal | 1 | 2 | 0 | 0 | 0 | 0 |
| Unassigned or missing office | 0 | 0 | 1 | 0 | 0 | 0 |
| **Total** | **5** | **4** | **3** | **9** | **6** | **10** |

One existing invited record is expired and still stored. Missing lifecycle states are established from retained invitation, email-verification and Broker ID generation events; a deleted original document is not available as a status snapshot.

## Salesperson and owner breakdown

The two count columns use invited / in-progress / registered. Missing counts use the best retained assignment/inviter evidence. Exact salesperson assignment is available for 14 missing records, original-inviter evidence only for two more, and nine remain unattributed. One retained reassignment event preserves both the earlier and later salesperson. No assignments were reconstructed by guessing or written back to CRM.

| Salesperson / owner | Current office | Current team | Account | Existing I/P/R | Missing I/P/R with lineage evidence |
|---|---|---|---|---:|---:|
| Jatin (jatin@omanaprojects.com) | Gladiator | Basant  | Active | 0/0/0 | 0/0/2 |
| mukesh (mukesh.tailor@omanaprojects.com) | Gladiator | Basant  | Active | 0/0/0 | 2/2/2 |
| Nakul (nakul@omanaprojects.com) | Gladiator | Basant  | Active | 1/0/0 | 2/0/2 |
| praveen (praveen@omanaprojects.com) | Gladiator | Basant  | Active | 0/0/0 | 0/0/0 |
| Ravindra (ravindra@omanaprojects.com) | Gladiator | Basant  | Active | 0/0/0 | 0/0/0 |
| Vaibhav (vaibhav@omanaprojects.com) | Gladiator | Basant  | Active | 1/1/1 | 1/0/1 |
| Ankit Chauhan (ankit@omanaprojects.com) | Titans | Vishnu | Active | 0/0/0 | 0/0/0 |
| Ved (ved@omanaprojects.com) | Titans | Vishnu | Active | 0/0/0 | 0/0/0 |
| Happy Patel (happypatel@omanaprojects.com) | Titans | Vishnu | Active | 2/0/1 | 0/0/0 |
| Akhilesh (akhilesh@omanaprojects.com) | Titans | Vishnu | Active | 0/0/0 | 0/1/0 |
| Tejas Suthar (tejassuuthar@omanaprojects.com) | Titans | Vishnu | Active | 0/0/0 | 0/0/0 |
| Abhishek (abhishek@omanaprojects.com) | Titans | Vishnu | Active | 0/0/0 | 0/0/0 |
| Ankur (ankur@omanaprojects.com) | Titans | Vishnu | Active | 0/0/0 | 0/0/0 |
| sameer aggarwal (sameer@omanaprojects.com) | Unassigned / missing | Unassigned / missing | Active | 0/0/0 | 0/0/0 |
| manik gupta (manik@omanaprojects.com) | Gladiator | Basant  | Active | 0/0/0 | 0/0/0 |
| Anupama (anupama@omanaprojects.com) | Royal | Manan | Active | 0/1/0 | 0/0/0 |
| Manan (manan@omanaprojects.com) | Royal | Manan | Active | 1/1/0 | 0/0/0 |
| Former/missing account 6b041e7ec0555b622b14b0dd | Unassigned / missing | Unassigned / missing | Account missing | 0/1/0 | 0/0/1 |
| Former/missing account 6b13d4121a906c0cba459cbe | Unassigned / missing | Unassigned / missing | Account missing | 0/0/1 | 0/0/0 |
| Unattributed original salesperson | Gladiator | Original team reference retained in dossiers | Unknown | — | 4/3/2 |

Mukesh has zero current brokers and six known missing records: two invited, two in-progress and two registered. Nakul has one existing invitation and four known missing records: two invited and two registered. Every one of these ten missing records has a manual deletion audit event.

Two existing records associated with missing accounts are preserved in Production: one in-progress broker and one registered individual broker. Their account references should be reviewed separately. They were not deleted, reassigned or recreated by this investigation.

## Exact recoverability and TEST preparation

| Result | Count |
|---|---:|
| Known missing broker records | 25 |
| Complete broker profiles recoverable from examined sources | **0** |
| Partial evidence dossiers preserved in isolated TEST | **25** |
| Original generated Broker IDs recovered | 10 |
| Former broker names retained in lead-unlink evidence | 3 |
| Deleted brokers with retained customer lead references | 3 |
| Exact salesperson assignment evidence | 14 |
| Additional original-inviter references | 2 |
| No attributable salesperson reference | 9 |
| Conflicts with currently stored Production Broker IDs | 0 |
| Production broker records restored | 0 |

All 25 original profiles lack sufficient surviving contact/business/registration content for a complete restoration. Their complete profiles are **not recoverable from the sources examined so far**. This does not establish permanent irrecoverability if an external export, registration copy or mailbox record can be supplied. Do not fabricate missing names, mobile numbers, emails, consent records or registration data.

The separate TEST collection `crm-broker-recovery-review-20261218` holds the 25 evidence dossiers under original broker ObjectIds. It preserves available office/team references, original Broker IDs, full retained broker activities, creation/registration evidence, manual deletion history and lead-unlink references. The three surviving customer leads remain unchanged in Production. This collection is not exposed as a Payload collection or normal broker endpoint. No partial dossier was inserted into active `crm-brokers` or marked registered.

Preparation replay returned **0 inserts and 25 unchanged dossiers**. Existing TEST CRM broker records, customer leads and Broker ID counters were verified unchanged. All dossiers have `restoreEligible:false` and require manual-deletion review. No original invitation token, OTP or authenticated session was restored.

## Recovery source search and limits

- Atlas: zero retained snapshots or restore jobs, no backup schedule, backups disabled and PIT disabled. The cluster listing including deleted clusters with retained backups returned only the current cluster. No temporary restore could be started without a source snapshot.
- MongoDB: no orphan private-registration or document records for the missing brokers. The alternate `crm-broker-privates` collection is empty. Key-recovery envelopes do not contain broker profile backups.
- Current customer leads and their audit history retain three former broker names/codes and lead references; these were preserved in TEST dossiers.
- Project and sibling website artifacts were searched for all 25 missing original IDs; no other matching source export was found outside this investigation's evidence.
- Filename search covered relevant backup/export candidates in Desktop, Documents and Downloads. Two downloaded CSV files contain customer lead report columns, not broker profiles. The older local TEST database archive contains no broker namespace. Legacy local database fixtures predate the retained broker history and were not represented as Production backups.
- Time Machine listing was attempted read-only outside the sandbox but macOS returned Operation not permitted and no machine directory; accessible backup coverage could not be established. No macOS privacy permissions were changed.
- No connected mailbox search tool is available in this session. Sent invitation/registration emails, staff-held exports, external backups and inaccessible Time Machine history remain possible external sources. Their existence or contents have not been verified.

## Protection release and next gate

Implementation `7698f48` has a READY protected TEST Preview: https://dholera-residential-g5pfp6w6j-rishu7-uxs-projects.vercel.app . Completed protection checks were accepted and were not repeated during this recovery investigation.

The candidate removes the automatic deletion scheduler, endpoint and executor for all statuses, preserves invitation expiry independently of records, and retains guarded manual deletion. LIVE still contains the legacy hourly schedule; previously inspected recent invocations returned 503. No confirmed running deletion executor was found in the current evidence, so no emergency configuration change was made.

Next recovery input is an authorized historical broker export, completed registration copy, sent invitation/registration mailbox evidence, or accessible external backup. Match each source against the staged original IDs and available Broker IDs, preserve provenance and audit history, and review all manual deletions before an exact restoration manifest is proposed. Then rehearse complete candidate inserts in isolated TEST with duplicate and assignment checks. Production recovery, Production indexes, main and LIVE promotion each remain subject to separate explicit approval. Code rollback must not reactivate the old cleanup scheduler or recreate TTL indexes.
