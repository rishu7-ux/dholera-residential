# Dynamic Meta Lead Ads integration — design checkpoint

Branch: `feat/meta-dynamic-forms-20261228` from verified active-form candidate `7ab6020e1d16e1eb92eeadffd9fe9cd86c68e947`. That candidate descends from LIVE source `192f5849d713b28d4ecd295f461f139273622e6e`. No Production activation is part of this plan.

## Existing implementation to retain

- HMAC-verified Page `leadgen` webhook, exact-ID retrieval, durable inbox with retries and leases.
- Contact consent evidence, form-specific question mapping, phone/email normalization, idempotency, Recycle Bin checks, and assignment transaction.
- TEST synthetic-lead membership and creation-time gates; Production ingestion, queue worker and notifications remain separately gated.

## Target flow

1. Maintain an allowlist of company-owned Pages and permitted ad accounts. Keep access tokens and the app secret in existing authorized secret storage; never store them in MongoDB or expose them to the admin UI.
2. Discover metadata through each authorized Page's `leadgen_forms` edge on a gated metadata-only schedule and on an unknown signed webhook event. Do not enumerate `/forms/{id}/leads` or import historical leads.
3. Normalize form metadata into a versioned fingerprint: Page/form IDs, name, question keys/types/allowed options, explicit contact notice text/hash, Privacy Policy URL, and `phone_otp_verification_type`. Store non-PII snapshots in `crm-meta-forms`; store policy revisions and actor/time in an append-only review audit.
4. Automatically adopt a new form only when it matches an already Super Admin-approved template exactly for required fields, consent semantics, notice, privacy URL, and `OTP_REQUIRED`. Stable known question keys/answer options can map automatically. Unknown or changed terms become `pending-review` and cannot create CRM leads.
5. Keep signed webhook IDs in the existing durable inbox. Extend its metadata with form ID, provider creation time, Page ID, ad ID and ad set ID. Require event time at or after integration activation, exact Page/form match, and a currently approved policy before exact-ID retrieval and CRM creation. Queue a pending-policy state for signed new-form events; never write customer PII in the queue or logs. Approval can release only eligible signed webhook events, never bulk historical form listings.
6. Resolve campaign/ad set/ad names from authorized Graph metadata when available. Store IDs exactly as strings and preserve unresolved IDs if a name request fails. No campaign, ad set or ad ID needs to be configured for ingestion.
7. Route using a reviewed policy: either an existing office ObjectId or a reviewed balanced-office rule. Resolve current eligible teams/salespeople from the database and advance the existing transactional round-robin counter once per unique lead. Do not infer office from ad names. Preserve the legacy assignment path for already approved forms until migration is verified.
8. Add a Super Admin-only Payload dashboard for campaign and form inventory, policy fingerprint/status, mapping, route, review history and sanitized failures. All approval actions require authenticated Super Admin, same-origin request, optimistic revision checks and an audit record. Team Leaders and Salespersons cannot approve or view policy controls.

## Fail-closed rules

- No verified consent, wrong/missing Privacy Policy, missing/optional OTP where required, unknown answer value, changed fingerprint, unapproved Page or route, stale event, or disabled ingestion => no CRM lead. Keep a sanitized pending/rejected reason for review.
- A form's OTP policy is established from Meta form metadata (`OTP_REQUIRED`) and controlled submission evidence; a lead response alone is not treated as an independent OTP attestation.
- Never auto-import leads found in a form listing. The only automatic admission source is a valid signed webhook after the integration activation boundary.
- Keep deleted-contact duplicate and Recycle Bin protection. Do not reactivate a recycled lead automatically.

## Configuration

Retain stable credentials and environment-level kill switches only. Move per-form IDs, consent/notice hashes, answer maps, metadata fingerprints and office routes from Vercel environment variables into reviewed MongoDB policy records. Backward-compatible reads for existing approved forms remain until TEST migration proves the new records are equivalent; remove legacy per-form variables only in a separately approved release.

## Implementation sequence and estimate

1. Metadata contract and read-only Graph capability test: **0.5–1 day**.
2. Policy collections, fingerprinting, discovery and review audit: **1.5–2 days**.
3. Dynamic webhook/inbox admission, mapping and strict consent/OTP validation: **2–2.5 days**.
4. Attribution enrichment and database-ID office routing with transactional rotation: **1–1.5 days**.
5. Super Admin dashboard and protected review actions: **1.5–2 days**.
6. Synthetic integration, security and regression tests; protected hosted Preview and controlled submissions: **1.5–2 days**.

Estimated engineering effort: **7–10 working days**. Hosted Meta testing and manual approval may add **1–2 days**. No paid editor or new Meta provider subscription is proposed. Existing Vercel/MongoDB/Meta API usage may rise modestly with form metadata discovery.

## TEST acceptance before any LIVE request

- Compatible new form and campaign/ad automatically discovered without deployment or per-form environment changes.
- Unknown notice, optional/missing OTP, missing/No consent, changed question option, wrong Page, stale/historical lead and unauthorized approval all fail closed.
- Exact-ID signed delivery creates one TEST CRM lead with mapped fields and campaign/ad attribution; duplicate replay creates none and does not advance assignment.
- Reviewed route assigns eligible staff in each configured office by database ID; office/team visibility and Recycle Bin protections remain intact.
- All existing approved-form, unrelated CRM, TypeScript, lint and build checks pass; protected Preview works with TEST database and Production gates OFF.

Production deployment, database migration, callback routing and ingestion activation require separate explicit approval after TEST evidence and a fresh backup/rollback review.

## Read-only API capability check (28 December 2026)

The existing authorized TEST Page credential can read the active form's `name`, `questions`, `privacy_policy_url`, `legal_content` and `phone_otp_verification_type` through Graph v27.0. The active form reported `OTP_REQUIRED`, the expected Privacy Policy URL, and a consent question whose label hash matches the currently approved notice hash. `privacy_policy` and `custom_disclaimer` are not readable fields on this form node (Graph error 100); use `privacy_policy_url` and the question label. This checked form metadata only and retrieved no customer lead.
