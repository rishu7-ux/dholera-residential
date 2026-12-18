# Broker and lead Recycle Bin candidate

Base: verified LIVE source `1779def6818c4661729a511e92ee985bc4c679f7`.
Branch: `feat/broker-recycle-bin-20261218`.

The candidate preserves the current database-defined Gladiator/Basant, Titans/Vishnu, Royal/Manan and individual salesperson mappings. Names are not written or migrated. Broker and lead records remain in their original collections with a deletion marker; unique indexes, original IDs, profiles, registration drafts, documents, assignments and customer lead links remain in place.

Super Admin sees one Recycle Bin with Brokers and Leads tabs. Broker management's Delete action and the lead dashboard's Move to Recycle Bin action use authenticated, same-origin APIs. Only active Super Admins (including the existing legacy administrator convention) can recycle and restore. Native permanent Payload deletion is denied and blocked by beforeDelete hooks, including Local API override attempts. Source enquiry/contact records are retained instead of being purged during duplicate ingress reconciliation.

Broker recycle revokes invitation, OTP and registration sessions; restore does not reactivate old credentials. An incomplete restored broker requires an authorized fresh invitation. The original lifecycle status and any generated Broker ID are retained. Lead recycle blocks queued notification jobs transactionally; restore does not replay those stale jobs. An SMTP handoff already in flight cannot be recalled.

## Query audit

- Broker runtime and Payload access exclude deletion markers, covering lists, counts, registered options, detail APIs, mutations and document access.
- Lead Payload access excludes deletion markers for every role, covering reports, exports, searches, dashboards and ordinary updates. The update hook also rejects changes to recycled leads.
- Raw backlog candidate selection, conditional update and remaining counts exclude recycled leads.
- Notification due scans, current lead checks, summary counts and send preparation exclude recycled leads; queued jobs are blocked on recycle.
- Broker-linked lead lists and counts and activity overview joins exclude recycled leads.
- Manual lead creation cannot link a recycled broker. Contact and idempotency duplicate checks retain recycled records to prevent duplicate identities.
- Retention scheduler and executor are removed by the carried-forward protection change. No Recycle Bin purge job or permanent broker/lead delete operation is introduced.
- No Production migration or index operation is part of this release.

## Verification

TypeScript: PASS. Lint: PASS with two existing Next.js navigation warnings.
Focused security, existing own-broker controls, current scope and index protection tests: 12 PASS.
Synthetic database integration: profile, documents, linked records, edit/resend exclusion and transaction rollback scenarios; 12 lifecycle/scope cases per scenario. Fixtures use three synthetic office/team pairs plus an individual salesperson, with invited/in-progress/registered brokers and linked synthetic leads. Audit failures roll back deletion and credential revocation. Original document bytes, IDs, assignments, notes, sources, statuses and lead links remain intact. Duplicate restores fail and unique broker contacts remain reserved. Exact-ID cleanup removes only created TEST fixtures.

Protected TEST build: PASS (`npm run build` in the authorized Vercel Preview environment). Authenticated hosted API delete/restore: PASS for Gladiator, Titans, Royal and individual scopes; office/team isolation, lead 404 while recycled, normal list/count exclusion, hard DELETE 403, staff Recycle Bin 403, anonymous 401 and foreign-origin POST 403. TEST broker/private/document/lead indexes have no deletion TTL. Production central-leads TTL check: zero indexes, read-only. All synthetic fixtures were cleaned by exact IDs.

Protected Preview build and signed-in API verification evidence are recorded in local `.artifacts/broker-recycle-bin-20261218/` files. No Production records or deployments were changed. Manual browser UI verification is pending; it is not marked PASS. No Computer Use was performed.

## Release and rollback

Production promotion requires separate explicit approval after reviewing the protected TEST Preview. Before activation, verify the final source/deployment checksum, current LIVE baseline, database identity and absence of deletion TTL indexes using read-only access. Any TTL removal needs its own reviewed migration and approval. Preserve the current LIVE deployment and rollback target.

Rollback must not re-enable the retired broker-retention cron or permanent deletion routes. Since records remain in place, a legacy app that ignores deletion markers could display recycled records; use a compatible rollback candidate with the deletion filters and disabled hard-delete routes. No data restoration or index changes are needed to revert UI code. Historical records already physically deleted before this feature remain subject to the separate recovery investigation.
