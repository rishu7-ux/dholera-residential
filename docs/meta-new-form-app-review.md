# Meta Lead Ads App Review: new OTP form

App: `1002593132925726` (Omana CRM Lead Integration). Page: Omana Properties. Form: `2513709082489017`.

## Permission request

- Request Advanced Access through App Review for `leads_retrieval` and `pages_manage_ads`, the permissions Meta lists for Production Lead Ads retrieval. Request `pages_manage_metadata` for the Page `leadgen` webhook. Include `pages_show_list`, `pages_read_engagement`, and `ads_management` only where the final token flow and requested ad fields need them. Do not request WhatsApp permissions for this integration.
- Complete any Meta Business Verification prompted after permission review. Publish the app only after review and the controlled delivery test pass.
- Keep the current Page webhook callback and `leadgen` subscription. Do not include the existing Google Sheets or WhatsApp integrations in this review flow.

## Reviewer instructions to submit privately in Meta

1. Sign in with the reviewer account or CRM TEST account supplied through Meta's private review fields. No password or token belongs in the repository or recording.
2. Open Omana Properties' new form `2513709082489017`. Submit a controlled property enquiry using a reviewer-owned contact method, an explicit **Yes** contact answer, and one value each for budget, site visit, and purchase timing. Complete the form's OTP if prompted.
3. In the isolated TEST CRM, locate the resulting lead by its Meta lead ID. Show the form ID, provider submission timestamp, notice version and URL, exact consent question answer, three selected answers, and permitted enquiry-only contact handling. Hide contact details in the recording.
4. Show that the Page `leadgen` event reaches the TEST callback and that Graph lead retrieval produces the same Meta lead ID. Show duplicate delivery keeps one lead and does not repeat assignment. Show the No and missing-answer diagnostic cases are rejected without creating a CRM lead.
5. Show the assigned office and salesperson for two distinct eligible TEST leads, one in Noida and one in Ahmedabad, using the existing Global Round Robin logic. Do not use Production customer records.

Record the login and each permission-dependent step as Meta requests. Attach the recording and exact reproduction steps within Meta App Review. The recording cannot be completed until the new form delivers a controlled lead and the isolated TEST CRM path is operational.

## Release gates outside App Review

- Verify the actual exported Yes/No, budget, visit and purchase values before setting form-specific policies to `verified: true`.
- Verify a real `leadgen` event and isolated TEST ingestion with the new form ID. The current Meta Testing Tool status is pending.
- Preserve Production ingestion and polling OFF until App Review, Business Verification, TEST checks, and explicit activation approval are complete.
