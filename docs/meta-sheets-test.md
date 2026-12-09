# Native Meta → Google Sheets → Omana CRM (TEST only)

Branch base: verified Meta consent candidate `7dc03be`, preserving the direct webhook/Graph path and existing LIVE Broker Delete source. Native Meta → Sheet delivery is owner-verified; this implementation does not claim a new live Google trigger run.

Approved source form: `2109761133313626`. Approved provider synthetic ID: `1893942564956764`.

## Controls and storage

`POST /api/meta/sheets` accepts one signed row. HMAC SHA-256 signs `timestamp + '.' + exact UTF-8 JSON bytes`; timestamps expire after five minutes. The dedicated random shared secret must be at least 32 characters and is separate from all Meta, broker, database and worker credentials. Neither token-bearing URLs nor customer contents are logged.

The route is hard-disabled in Production. TEST enablement requires the existing MongoDB identity guard, explicit form and exact synthetic-ID allowlists, and `META_SHEETS_NOT_BEFORE`. It rejects old/future events and numeric/scientific-notation IDs (precision may already be lost). IDs and Indian phone prefixes are normalized. It calls the existing transactional central lead ingestion/global rotation engine, retaining the same provider-ID idempotency key as direct Meta. Contact checks also cover canonical/country-code phone variants. No existing lead or account is rewritten. Historical imports are not enabled.

Native columns are read-only, including `lead_status`. No Conversions API calls or hooks are added. Script retries do not advance assignment for duplicates. Existing direct Meta service stays intact; its common contact normalization is made consistent with Sheets.

## Consent gate — unresolved, not assumed

The supplied native export columns contain **no checkbox response**. Neither delivery, `lead_status`, form activation nor a customer's contact details establish the missing affirmative response. Native absence is not proof the customer refused; it is insufficient evidence for this CRM guard.

The existing consent policy and validator remain mandatory. A restricted `CRM Consent Evidence` tab may carry **actual verified provider evidence**, using `lead_id | form_id | provider_responses_json`. Only authorized integration administrators may edit that tab or the bound script. Do not populate affirmative values from assumptions or treat this tab as an approval override. Example checkbox keys in tests are SYNTHETIC ONLY and are not approved for the actual form.

Options requiring completion before real ingestion: obtain the actual consent response through an authorized provider/export path; or approve a reviewed explicit consent question whose actual answer is exported, with a corresponding evidence mapping change. No such form/campaign or policy change has been made here. Current native rows will return `CONSENT_EVIDENCE_REQUIRED` and be retained as BLOCKED.

## Setup once Sheet details and evidence are available

1. Provide the existing Google Sheet URL and exact source tab. Do not share account passwords or access tokens. Keep the spreadsheet private to authorized personnel.
2. In that Sheet, Extensions → Apps Script: install `scripts/meta-sheets/Code.gs` and its manifest. This is a bound script, not a published web app. Restrict script editors: Script Properties are readable by editors.
3. Configure Script Properties privately: `ENABLED=0`, `SPREADSHEET_ID`, `SOURCE_TAB`, `CRM_ENDPOINT=https://<approved-TEST-preview>.vercel.app/api/meta/sheets`, `CRM_SHARED_SECRET`, `APPROVED_FORM_IDS=2109761133313626`, `TEST_LEAD_IDS=1893942564956764`, `NOT_BEFORE=<approved UTC cutoff>`. If necessary, use the existing private Vercel protection automation secret as `VERCEL_PROTECTION_BYPASS`; never disable project protection.
4. Configure deployment-scoped TEST equivalents: `META_SHEETS_ENABLED=1`, `META_SHEETS_SECRET=<same dedicated secret>`, `META_SHEETS_APPROVED_FORM_IDS`, `META_SHEETS_TEST_LEAD_IDS`, `META_SHEETS_NOT_BEFORE`, and the existing `META_FORM_CONSENT_POLICIES` with verified keys/approved disclosure version. Maintain existing TEST identity and all emails OFF. Production and direct Meta ingestion/workers stay OFF. Preview's existing `META_TEST_LEAD_IDS` must include the same exact synthetic ID for the shared ingestion guard.
5. Choose the cutoff explicitly. For the previously delivered synthetic ID, use an approved cutoff covering only that synthetic test's creation time; the exact-ID restriction remains required. Never set a broad historical cutoff to import real rows.
6. Only after the consent gate passes, set `ENABLED=1`, run `pollOmanaMetaTest` once, and authorize the script under the company-controlled account. Then run `installOmanaTestPolling` (five-minute schedule). Google imposes execution and daily quotas; no paid API service is added.
7. Inspect `CRM Sync State` (separate tab): DONE/DUPLICATE, RETRY, BLOCKED or FAILED. Retrying network/5xx/429 errors uses exponential backoff, maximum eight attempts. BLOCKED validation/auth/consent failures remain available for correction and recheck hourly. For exhausted FAILED entries, an authorized operator may reset status to RETRY, attempts to 0, and next_attempt_ms to 0 after resolving the cause; never edit the source `lead_status`.
8. Run `stopOmanaTestPolling` after controlled verification; disable the TEST route and clean up only owned synthetic CRM records after manual acceptance. No trigger, secret or deployment has been activated by this code change.

Script uses a lock, bounded batches and a durable ledger, so lost acknowledgements replay safely. Source rows are scanned incrementally and revisited to recover late changes. At higher volume, monitor Google execution/property/URL-fetch quotas and ledger size; no unlimited-throughput claim is made.

## Verification

21 focused unit/Apps Script VM/regression tests PASS. TypeScript, changed-file lint and isolated build with exact locked Next.js 16.4.5 PASS (build reports compilation warnings, no build errors). An actual guarded TEST MongoDB run verified one insertion under concurrent Sheets submissions, exact-ID dedupe against direct Meta, normalized phone dedupe, campaign/consent storage, assignment scope, no duplicate global rotation advance, and exact synthetic-ID cleanup. Existing full Noida/Ahmedabad rotation scenario evidence is reused, not rerun or claimed as new Production testing.

Actual Google Apps Script authorization, schedule execution and hosted Sheet → API delivery remain pending Sheet access/setup and actual consent evidence. Synthetic fixture consent values were never asserted as the real Meta test lead's checkbox response.

Official references:
- https://developers.google.com/apps-script/guides/triggers/installable
- https://developers.google.com/apps-script/guides/services/quotas
- https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/retrieving
