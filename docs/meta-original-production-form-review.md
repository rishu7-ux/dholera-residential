# Original Production form — mapping preparation

Status: **unapproved mapping; ingestion and polling must remain disabled**.

- Form: `1210686461616936` (Omana Dholera - CRM PRODUCTION).
- Spreadsheet: Omana Meta Leads - CRM PRODUCTION, source tab `Sheet1`.
- User-confirmed exported consent column: `i_agree_that_omana_projects_may_contact_me_by_phone,_whatsapp_or_email_regarding_my_property_enquiry_and_site_visit_preferences._my_personal_information_will_be_handled_according_to_the_omana_projects_privacy_policy.`
- The two existing rows were reported to be synthetic. Do not ingest or assume they contain real consent.
- Exact exported affirmative and negative values: **pending observation**. Provider option keys are not proof of Sheet exports. Do not set `verified:true`, allowlist this form, or apply a Production consent policy until both values and the notice have been reviewed.
- The approved notice version and hash must match the reviewed wording, as required by the existing Production release policy. No consent is inferred from submission or a form ID.
- Retain the existing fail-closed rules: reject missing, blank, negative, dummy, unrecognized and unapproved values. The server must validate evidence for each lead; a Sheet answer alone must not bypass that validation.
- Keep Apps Script `ENABLED=0`, `PRODUCTION_APPROVED=0`, Production ingestion switches off, and scheduled polling uninstalled pending separate authorization. Do not modify `lead_status` or initiate Conversions API events.

## Controlled export verification

1. With the original form and the existing native connection, create one clearly labelled synthetic Yes response and one clearly labelled synthetic No response using the Meta lead testing workflow. Do not use real customer data, modify campaigns, or request historical sync.
2. Read only the form ID, exact consent column header, and exact Yes/No exported cell values. Verify both rows are test leads; do not copy personal data or credentials into logs or issues. A Meta test-tool dummy answer is not consent.
3. Review values and the notice against the existing server consent guard. Only after explicit review prepare a form-specific policy with an exact affirmative and distinct negative value. Do not approve dummy, blank, missing, unrecognized, or negative answers. Record the synthetic IDs for exclusion and select a future activation cutoff that excludes every test row and all historical leads.
4. Verify duplicate handling, assignment and consent with isolated TEST fixtures if changes require it; do not import test rows into Production. Any deployment, Production configuration changes or polling activation require separate authorization.
