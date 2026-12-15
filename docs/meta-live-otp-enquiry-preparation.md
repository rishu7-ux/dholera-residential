# Existing LIVE OTP form — isolated preparation

Company-side project approval recorded from the user's instruction on 15 December 2026. This is not legal clearance, customer consent, approval of a per-lead evidence rule, or authorization for Production activation.

Original active form `1666272221663594` remains unchanged; phone OTP is required, but OTP is not contact consent. The intended source is the company Sheet **Omana Meta Leads - LIVE OTP**. Verify its exact spreadsheet ID, connection, access restrictions and `Sheet1`/actual source tab before any configuration. No historical customer rows are to be retrieved or imported.

The user reported successful execution of `prepareOmanaLiveOtpScript` at 15:35:24 IST with both switches `0`, no visible polling triggers and credentials unchanged. A later Apps Script identity error and screenshot of the Meta-connected sheet identified a transcription error: the approved sheet ID is `17_Y88jDXpLsgV-bl99C08ZBqpJEKLIkiTAsw-hSwiCo` (uppercase I). The corrected bound-sheet and stored-property checks passed during the local key-match verification. Do not infer that the earlier helper execution used this corrected source. Native Sheet delivery is user-reported PASS; customer-selected answer values remain unverified. This is distinct from the original Production form spreadsheet `1YkaUb2Hq_luhvU4axe5r-rCP9p5s9YNQqQWQeb6lP7I`.

The existing validated Sheets, HMAC, cross-path Meta lead ID idempotency, isolated TEST controls and global assignment engine are integrated on this branch based on LIVE `aa071bc`. No new consent basis, form allowlist, Production cutoff, credentials, delivery switches or scheduler is activated. The original form `1210686461616936` and earlier verification remain unchanged.

The user reports synthetic lead `2106897863158605`, created `2026-12-15T03:36:44-05:00`, delivered to the connected Sheet (user-reported PASS). Record it for exclusion; no denylist is activated. The OTP form exposes questions for investment budget, visit timing and purchase timeline. The user supplied the Sheet headers matching these keys; customer-selected answer values remain unverified; do not guess mappings or infer contact permission from these fields. The current Sheets mapper does not populate the custom budget, visit or purchase fields. An exact reviewed mapping and targeted isolated tests remain required.

A verified per-lead enquiry contact evidence rule, legal/company review, retention/privacy decisions and any required Meta authorizations are outstanding. Existing consent guards remain fail-closed; no customer lead enters CRM or assignment solely based on OTP, form submission, policy approval, or an invented answer. Promotional contact is outside this approval.

Set an approved future cutoff only after all historical leads and synthetic test records, including `1809250236823052`, `1139643312236375`, and `2166519391417411`. IDs are recorded for exclusion, not an implemented denylist. Set approved form scope, HMAC, database identity and five-minute scheduler only after separate explicit authorization and staged verification. Preserve broker settings, original assignments, websites and existing records. Current Production polling and new ingestion are disabled; no Production environment or campaign changes are authorized.

## Candidate field mapping — pending actual Sheet export verification

The following question keys were retrieved from Meta form metadata and confirmed by the user as Sheet headers. Capture actual customer-selected answer encodings without copying customer data. Do not allowlist or enable the form until the consent evidence rule and per-form mapping have been reviewed and approved.

| Meta form field | Intended CRM field | Status |
| --- | --- | --- |
| `full_name` | Customer name | Existing standard mapping; verify Sheet header. |
| `phone_number` | Customer phone | Existing phone normalization; verify Sheet header and format. |
| `email` | Email | Existing standard mapping; verify Sheet header. |
| `city` | Attribution city | Existing standard mapping; verify Sheet header. |
| `state` | Attribution state | Existing standard mapping; verify Sheet header. |
| `what_is_your_property_investment_budget?` | Budget / attribution plotBudget | Header user-confirmed; Sheet mapper does not yet populate this field. |
| `when_you_will_available_for_office_visit_and_site_visit_` | Visit preference | Header user-confirmed; Sheet mapper does not yet populate this field. |
| `when_are_you_planning_to_purchase?` | Purchase timing | Header user-confirmed; storage/mapping design is not yet approved. |

All optional answers must remain absent when missing and retain the provider's exact meaning. Existing CRM field names, source records, assignment, common Meta ID deduplication and consent validation must remain unchanged. Do not treat contact details, OTP, a budget answer or this table as consent. The final form-specific mapping requires actual exported header evidence and a separately reviewed implementation with isolated TEST coverage.

`lib/crm/meta-otp-candidate-mapping.ts` is an isolated pure candidate mapper with synthetic coverage. It is deliberately not connected to CRM ingestion; actual Sheet headers and answer values remain unverified. The new Sheet ID and source tab are required before preparing its Apps Script helper.
