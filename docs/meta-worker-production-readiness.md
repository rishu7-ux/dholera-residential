# Meta queue worker release controls

This candidate adds a scheduled queue drain at `/api/meta/worker`. It does not poll Meta for new forms or leads. The scheduled GET requires the existing `CRON_SECRET` bearer credential and stays closed until `META_EXTERNAL_ENABLED=1`, `META_QUEUE_WORKER_ENABLED=1`, and `META_PRODUCTION_INGESTION_ENABLED=1` are explicitly set in the verified Production project. Missing values mean no database connection or queue processing. Production activation is a separate approval.

In Preview, the worker additionally requires the existing isolated staging database identity, `META_TEST_ONLY=1`, `META_TEST_INGESTION_ENABLED=1`, the approved OTP form ID, disabled CRM email delivery, and a bounded TEST admission window. The existing lead retrieval path still validates synthetic test lead membership, form, exact selected answers, and consent. The queue leases jobs; the central lead idempotency key and assignment transaction prevent extra records or counter advances on replay.

Meta email notifications have a separate default-off `META_CRM_EMAIL_NOTIFICATIONS_ENABLED` flag. Assignment, reassignment, follow-up, and team summary paths exclude Meta leads while it is off. Already queued Meta assignment or follow-up jobs are blocked before SMTP. Existing non-Meta notification behavior remains enabled by its existing controls.

The read-only `POST /api/internal/meta-runtime-identity` diagnostic requires the existing `CRON_SECRET`, the verified project ID, an expiry no more than 15 minutes ahead, and the expected database name and SRV host. It pings the connected database and returns only `{ "result": "PASS" }` or `{ "result": "FAIL" }`. No collection is read and no URI or customer field is returned. It stays unavailable until `META_RUNTIME_IDENTITY_EXPIRES_AT`, `META_RUNTIME_EXPECTED_DB`, and `META_RUNTIME_EXPECTED_HOST` are set for an approved short diagnostic window. No Production variables are changed by this branch.

## Later authorized release gate

1. Recheck the current LIVE deployment and source, verify a fresh encrypted logical backup with a successful isolated restore, and capture baseline record IDs, assignments, and counts.
2. Confirm the exact deployed Production database using the short-lived diagnostic and independently verify the protected candidate and callback HMAC. Confirm Meta ingestion, worker, polling, and notifications are still off before promotion.
3. Confirm a compatible READY rollback deployment. The current LIVE `dpl_9JF7oJvXZRTzsix7dRtyHuPwyiqx` is the current code rollback candidate; recheck its READY state immediately before any release. Restoring the prior callback alias and disabling the new Meta flags are the first containment steps. Keep inbox records for reconciliation; do not restore the entire backup over Production.
4. Obtain a qualifying authorized paid-ad Lead ID for exact-ID, read-only Graph retrieval. Keep the Vercel revoked-bypass finding open until Vercel confirms effective invalidation or equivalent evidence resolves it.
5. Obtain separate approval before Production deployment, callback routing, or ingestion activation. Keep polling and notifications disabled unless separately approved.

The isolated TEST exercise uses synthetic data only, cleans up its exact lead and inbox fixture, and leaves the office assignment counter at its advanced TEST position as evidence of one assignment. No temporary hosted TEST admission was opened by this candidate.
