# Separate TEST contact-consent form and verified export mapping

Branch base `c4517c2`. Existing installed Code.gs/manifest remain unchanged. User confirms credentials saved, Google authorization PASS, Sheet1 resolved, ENABLED=0. Exact installed source comparison is still pending the two clipboard-helper results; no access to the private Google editor is available here.

## Separate form — prepared, not created or published

Use the prepared specification `config/meta/test-contact-consent-form.json` in Meta Business Suite → All tools → Instant Forms → Create form. Select Page Omana Properties (553642847833834). Create a separate form named **Omana CRM TEST — Explicit Contact Consent — 20261209**; do not edit/duplicate campaign connections or alter the old form 2109761133313626.

Collect Full name, Phone number, Email, City, State. Add a required multiple-choice question using this exact approved wording:

> I agree that Omana Projects may contact me by phone, WhatsApp or email regarding my property enquiry and site visit preferences. My personal information will be handled according to the Omana Projects Privacy Policy.

Choices: **Yes, I agree** / **No, I do not agree**. No preselected choice. The negative choice must remain available. Privacy URL https://omanaprojects.com/privacy-policy ; ending URL https://omanaprojects.com/ . Save a draft only. Do not publish the app, run an ad, attach this form to a campaign, or enable CRM polling. The official create-form API has no documented draft-status parameter; therefore no API creation request was sent.

After draft review, obtain the actual new form ID and connect only this separate TEST form to an isolated native Sheet source. A new form must never be silently approved under the old ID. Before controlled form submission, obtain approval for the TEST-form availability/connection if required. Record the returned synthetic lead ID. Inspect the actual exported question column and exact answer values; do not guess the generated header or copy Yes into an old row. No retrospective consent may be assigned to lead 1893942564956764.

## Mapping implementation

`META_SHEETS_QUESTION_CONSENT_POLICIES` maps actual form ID to:
- `verified: true` only after actual export/header and rendered question review;
- `column`: exact observed export header (not necessarily the proposed API key);
- `affirmativeAnswer: "Yes, I agree"`;
- `negativeAnswer: "No, I do not agree"`;
- `disclosureVersion`: the reviewed notice version;
- `disclosureSha256`: fingerprint from the prepared specification.

No active configuration is supplied: the form ID and actual column are not yet known. Until then the hosted existing guard still rejects missing evidence. Missing/No/blank/wrong-valued answers and unverified or changed-wording policies fail closed; configured declines cannot fall back to an unrelated checked legacy checkbox. Original direct Meta checkbox retrieval remains unchanged. Existing legacy checkbox policies still operate for other forms.

Evidence is stored transactionally with the lead in existing attribution: basis `exported-contact-question`, original answer, exact header, wording fingerprint, version, provider creation time and server retrieval time. `responses` is empty: no checkbox answer is fabricated. The answer authorizes only the specified enquiry follow-up; it is not promotional consent.

The current Apps Script forwards additional exported columns already, so this backend mapping requires no polling-code change or new credentials. Keep native lead_status read-only. Production remains hard-disabled by the existing Sheets TEST gate.

## Remaining controlled verification

1. Receive installed Code.gs and manifest comparison PASS results (no secrets).
2. Review the separate draft and exact new form ID; configure native Sheet connection without changing campaign forms.
3. Obtain actual synthetic export answer/header and exact new lead ID; verify mapping before marking its policy verified.
4. Prepare a new guarded TEST-only Preview and exact synthetic allowlists; preserve existing secrets and cutoff. Test No/missing rejection before Yes acceptance.
5. Only under separate enablement authorization, run one controlled poll and verify one customer lead, actual consent evidence, assignment, duplicate/no-extra-rotation and scoped UI. Stop polling and exact-ID clean up after acceptance.

No polling trigger, Meta form, campaign, external email or Production configuration was changed in this implementation.
