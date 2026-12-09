# Meta consent evidence — TEST candidate

The Graph lead request now includes `created_time` and `custom_disclaimer_responses`. Required contact checkboxes must be affirmative; missing, malformed, duplicated, unchecked or unknown response encodings fail before CRM ingestion. An unchecked optional marketing checkbox remains false and grants no promotional permission.

Configure `META_FORM_CONSENT_POLICIES` only after recording the actual provider checkbox keys and the approved disclosure version for each approved form. JSON shape:

```json
{"FORM_ID":{"disclosureVersion":"RECORDED_APPROVED_NOTICE_VERSION","privacyPolicyUrl":"https://omanaprojects.com/privacy-policy","requiredCheckboxKeys":["ACTUAL_CONTACT_CHECKBOX_KEY"]}}
```

These are placeholders, not enabled configuration. Never assume a key such as `optional_1` is the contact checkbox. The existing approved form `2109761133313626` has approved enquiry-only wording and a user-confirmed required checkbox. Saved API form metadata does not identify its checkbox key. Determine that key from a controlled synthetic response or authoritative Meta form metadata, and bind it to the approved wording. If required responses are not exposed by Meta, do not invent consent: resolve the documented evidence basis before activation.

Evidence is stored in the existing `central-leads.attribution.consentEvidence` object in the same transaction as the lead. It includes disclosure version, form ID, privacy URL, provider response values, provider creation time when supplied, and server retrieval time. Existing records are unchanged; no migration, bulk backfill, new collection or broader data access is introduced. Generic existing consent fields remain backward compatible; the detailed per-form version is in attribution.

TEST result: 12 focused unit/regression tests passed; actual isolated TEST ingestion/readback and exact-ID cleanup passed. No provider calls, emails or hosted worker activation were performed. Existing distribution/duplicate evidence is reused; TEST assignment sequence was not reset. Production ingestion/workers and existing hosted receipt-only configuration are unchanged.

## Remaining Meta eligibility decision

Owner has confirmed all seven permissions Ready for testing, Marketing API Limited access, Required Actions 0 and settings complete. Existing ownership/system-user evidence remains accepted. Tech Provider access verification concerns services accessing other businesses' data; do not enroll an internal-only integration automatically. Nevertheless Meta's Marketing API authorization documentation labels Limited tier development-only, and the Lead Ads guide describes App Review for lead retrieval. A clean Publish screen is not proof that public lead retrieval is authorized. Obtain Meta's account/use-case-specific confirmation of the own-business production path, any Full-tier/App Review/Business Verification requirements, and whether these can be completed without Tech Provider enrollment. Do not publish or apply for irreversible enrollment in this task.

Sources reviewed 2026-12-08:
- https://developers.facebook.com/docs/development/release/tech-providers/
- https://developers.facebook.com/documentation/ads-commerce/marketing-api/get-started/authorization
- https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/retrieving
