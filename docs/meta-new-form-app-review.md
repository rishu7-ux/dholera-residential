# Meta Lead Ads App Review: new OTP form

App: `1002593132925726` (Omana CRM Lead Integration). Page: Omana Properties. Form: `2513709082489017`.

The app is Published with zero dashboard required actions. The Lead Ads permissions are still shown as Ready for testing; publication alone is not Advanced Access approval.

## Permission request

- Request Advanced Access through App Review for `leads_retrieval` and `pages_manage_ads`, the permissions Meta lists for Production Lead Ads retrieval. Request `pages_manage_metadata` for the Page `leadgen` webhook. Include `pages_show_list`, `pages_read_engagement`, and `ads_management` only where the final token flow and requested ad fields need them. Do not request WhatsApp permissions for this integration.
- Complete any Meta Business Verification prompted after permission review. The app is already Published; do not change campaign delivery to prepare this review.
- Keep the current Page webhook callback and `leadgen` subscription. Do not include the existing Google Sheets or WhatsApp integrations in this review flow.

## Reviewer instructions to submit privately in Meta

1. Sign in with the reviewer account or CRM TEST account supplied through Meta's private review fields. No password or token belongs in the repository or recording.
2. Open Omana Properties' new form `2513709082489017`. Submit a controlled property enquiry using a reviewer-owned contact method, an explicit **Yes** contact answer, and one value each for budget, site visit, and purchase timing. Complete the form's OTP if prompted.
3. In the isolated TEST CRM, locate the resulting lead by its Meta lead ID. Show the form ID, provider submission timestamp, notice version and URL, exact consent question answer, three selected answers, and permitted enquiry-only contact handling. Hide contact details in the recording.
4. Show that the Page `leadgen` event reaches the TEST callback and Graph retrieval produces the same Meta lead ID. Use a newly submitted Meta test lead created after the hosted TEST cutoff. Show the resulting TEST CRM record and inbox completion, then demonstrate that duplicate delivery retains one record, its assignee and the office rotation counter. Reuse the completed No and missing-answer diagnostics to show they cannot create CRM leads.
5. Demonstrate two newly submitted, distinct eligible TEST leads assigned through the direct Meta office rotation, one in Noida and one in Ahmedabad. Show that the pre-existing individual salesperson remains available to the general CRM rotation. The earlier controlled lead was assigned by the previous global policy and remains unchanged. Do not use Production customer records.

Record the login and each permission-dependent step as Meta requests. Attach the recording and exact reproduction steps within Meta App Review. Do not present the demonstration as complete until the hosted TEST webhook-to-CRM path, both office assignments, and any OTP step have been independently observed.

## Verified controlled TEST evidence — 2026-12-17

- Meta Testing Tool reported Success for a new Preview Form lead. Vercel Preview deployment `dpl_FjwPnHq76mMsFZLAvbS9BDzskJHK` returned HTTP 200 at 08:12:21 UTC; its sanitized runtime receipt reported one leadgen event, valid signature and `receipt-only-no-ingestion` mode.
- Exact Graph lead retrieval matched the approved form. The actual budget, visit, purchase and explicit Yes values passed the form-specific mapper; the contact had no TEST phone/email collision before ingestion.
- Guarded local TEST ingestion saved one lead with matching answer and consent evidence. It created one automatic assignment activity, assigned an individual salesperson, and left office/team empty as that pool requires. Exact-ID duplicate verification retained one record and did not advance the rotation counter.
- No personal data, OTP or access tokens are included here. The Preview Form run did not establish that an OTP challenge was presented or completed.

## Release gates outside App Review

- The Yes, budget, visit and purchase values are now verified from the controlled Preview Form lead. The negative consent path remains covered by isolated diagnostics; do not infer customer permission from a dummy or missing answer.
- Preview deployment `dpl_E6w9WLxN23TB2VTAH2HZ3D1Feg4M` from `a81458a` contains the short-lived, Meta-test-lead-only hosted processor and direct Meta rotation that alternates Noida and Ahmedabad even when office rosters have different sizes. The existing TEST callback alias points to this deployment and passes the webhook challenge. A signed replay of the earlier lead was acknowledged but excluded by the future cutoff: no inbox job was queued and the new Meta office counter stayed at zero. Hosted creation and actual Noida/Ahmedabad assignment require fresh controlled submissions and remain pending.
- Preserve Production ingestion and polling OFF until App Review, Business Verification, TEST checks, and explicit activation approval are complete.
