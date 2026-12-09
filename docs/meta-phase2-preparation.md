# Meta Phase 2 preparation — 2026-12-05

Phase 1 accepted by owner: all six final authenticated manual UI checks PASS at
8fa33a8fc5628b38542371e1b2f5233276212ae5. Previous automated evidence remains accepted.
This branch starts at that exact source. No external activation or Production deployment.

## Owner setup sequence

1. Open https://business.facebook.com/settings and select the existing Omana Business Portfolio.
   Record its Business ID; use the existing Page and ad account. Do not create duplicate assets.
   Confirm a company administrator has full control and two-factor authentication enabled.
2. Under Accounts → Pages and Ad accounts, verify the relevant Page and ad account belong
   to, or are shared with, this portfolio. Grant the integration operator Page advertising
   access and appropriate ad-account access. Under Integrations → Leads access, grant the
   operator and CRM app lead access if customized access is enabled.
3. Open https://developers.facebook.com/apps. Reuse an appropriate company-owned app or
   create a business app with the Marketing API/lead retrieval use case offered by Meta.
   Associate it with the existing portfolio. Add the operator as app administrator/developer.
   Product and use-case labels vary with Meta's current app creation flow.
4. Configure app contact email, approved HTTPS privacy-policy URL, data deletion instructions
   or callback, app domains, and required business details. Complete Business Verification
   and App Review/Advanced Access requirements shown in the app dashboard before real leads.
   Development mode is limited to eligible app-role test users; do not assume it covers public leads.
5. Request leads_retrieval, pages_manage_metadata, pages_show_list, pages_read_engagement,
   ads_management and pages_manage_ads as applicable to Meta's lead retrieval requirements.
   Do not request unrelated business_management or insights permissions for this phase.
   Confirm actual granted scopes, Page tasks, token expiry and asset access before activation.
6. Obtain a Page access token through the authorized operator (or eligible company system-user
   flow). A token is not guaranteed permanent. Keep the app secret and token out of chat,
   source, screenshots, client bundles and command arguments. Configure them privately in
   approved TEST deployment secrets only after authorization. Never reuse a Production token
   in synthetic tests without explicit approval.
7. Supply non-secret Business ID, App ID, Page ID, ad-account ID and approved Instant Form IDs.
   Review each form's privacy notice, contact consent and field mappings. The initial adapter
   requires full_name or first_name/last_name, phone_number and optional email.
8. Select a currently supported Graph API version in the app dashboard and pin that exact
   version as META_GRAPH_API_VERSION. No guessed version is embedded in source.
9. After authorized TEST hosting, configure Webhooks → Page → leadgen. Callback path is
   /api/meta/webhook on the approved TEST origin. The route is currently disabled, so callback
   verification cannot succeed until scoped TEST activation is authorized. Use a separate random
   verify token. GET challenge validation and POST raw-body SHA256 validation are implemented.
10. Subscribe the Page to the app with POST /<PAGE_ID>/subscribed_apps and
    subscribed_fields=leadgen using the Page token. Merely subscribing the app's webhook
    product is insufficient. Use an authorized server-side tool; do not paste tokens into chat.
11. Use Meta's Lead Ads Testing Tool with an approved form and synthetic contact details.
    Verify Graph retrieval, CRM deduplication, one assignment, role visibility and retry behavior.
    Do not publish paid ads to test the connection.

Official references:
- https://developers.facebook.com/docs/graph-api/webhooks/getting-started/
- https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-leadgen/
- https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving/
- https://developers.facebook.com/docs/marketing-api/guides/lead-ads/
- https://developers.facebook.com/docs/business-management-apis/system-users/overview/

## Secure configuration (none configured by this change)

META_EXTERNAL_ENABLED=0 (default; separate approval needed for 1)
META_APP_SECRET: private app secret
META_WEBHOOK_VERIFY_TOKEN: separate random secret
META_PAGE_ACCESS_TOKEN: private scoped Page token
META_PAGE_ID: allowlisted Page
META_GRAPH_API_VERSION: supported pinned version, e.g. vXX.0 (not a literal placeholder)
META_APPROVED_FORM_IDS: comma-separated reviewed form IDs
META_FORM_CONSENT_APPROVED=0 until documented form consent review

No NEXT_PUBLIC secrets. Internal TEST ingestion keeps its existing independent guard.
External requests call the shared validated ingestion path only after signature, Page and form
authorization. Existing transactional contact dedupe and assignment remain unchanged.
Failures return retryable errors; repeated successful events reuse existing dedupe protection.
Current preparation handles at most 20 events per request and 256 KiB bodies. A durable
authenticated inbox/retry worker is still required before public activation to handle larger
Meta batches and retrieval failures beyond Meta's retry window. No success is claimed for that gate.
No credential storage UI, OAuth onboarding or token refresh automation is implemented here.

## Separate dependency security review

Approved source declares next and eslint-config-next 16.4.5. A fresh production dependency
audit reported no advisory under the next package; this is not proof that every advisory is
resolved. The audit reported 23 dependency findings overall (2 critical, 12 high, 9 moderate).
No dependencies were changed. Preserve and assess the specific outstanding advisory and
affected version range independently before release; this preparation is not a security upgrade.
Audit evidence is stored outside the deployable source in ../security-audit.json.

## Activation gates

Owner confirms assets, operator access, reviewed form consent, privacy/deletion URLs and
scoped secret configuration. Meta grants required access. Complete hosted signature/Graph/
retry tests and durable processing preparation, then request separate activation and Production
deployment approval. Existing TEST UI acceptance does not constitute real Meta delivery evidence.

## Durable processing — 2026-12-07

Integrated on the verified LIVE ccfc9fb baseline; Broker Delete remains intact.
Webhook signature and Page validation precede durable majority-acknowledged inbox writes.
`crm-meta-webhook-inbox` uses deterministic Page/lead `_id` keys. Only identifiers,
lease state and sanitized outcome codes are saved, never tokens or form PII.
A five-minute worker uses existing CRON_SECRET bearer authorization. External integration
must be enabled explicitly; it remains OFF in this TEST release. GET challenge-only
verification may be enabled on Preview with META_WEBHOOK_VERIFICATION_ENABLED=1;
this does not enable POST delivery, Graph retrieval or ingestion.
Atomic worker leases expire after two minutes. Failed work retries with bounded exponential
backoff; eight failed attempts retain an exhausted record. Super Admin can explicitly requeue
a failed job via same-origin POST /api/meta/worker with {"id":"PAGE:LEAD"}.
An interrupted job after ingestion safely reuses the existing transactional Meta idempotency
and contact deduplication; no additional assignment is made. No office is created.
Preview cron execution is not automatic on Vercel: authorized synthetic tests invoke the
worker directly. Production scheduling remains subject to separate activation approval.

Exact TEST activation variables:
- META_EXTERNAL_ENABLED=0
- META_WEBHOOK_VERIFICATION_ENABLED=1 (Preview GET verification only)
- META_WEBHOOK_VERIFY_TOKEN: rotated private TEST secret
- META_APP_SECRET, META_PAGE_ACCESS_TOKEN: not configured until authorized
- META_PAGE_ID, META_APPROVED_FORM_IDS: actual approved non-secret IDs
- META_GRAPH_API_VERSION: pin the supported version in the Meta App dashboard
- META_FORM_CONSENT_APPROVED=0 until approved
- CRON_SECRET: existing worker credential, never expose to Meta

A public callback needs a narrowly selected Preview domain protection exception; do not
disable project-wide protection or use a secret bypass query parameter in the callback.

## Synthetic-only safety gate — 2026-12-08

Preview ingestion now requires META_TEST_ONLY=1 and an exact numeric
META_TEST_LEAD_IDS allowlist (maximum 100 IDs). The existing staging identity
validator must accept the project/host/database/username and disabled SMTP.
Signed webhook events outside the list are acknowledged but never queued or
retrieved. Graph retrieval and the shared ingestion boundary independently
recheck the same list, protecting against stale inbox jobs. An empty list
permits no leads. Test settings are refused in Production. No wildcard mode.

Recommended initial approval candidate: 1465752455603527 — Dholera ( Akru/Valinda).
It is ACTIVE in completed discovery. Selection is a recommendation, not consent
approval. Review its fields/privacy consent before approving synthetic use.
No Page subscription or synthetic lead creation has been performed.

## Corrected TEST form — 2026-12-08

Owner replaces old candidate 1465752455603527 with 2109761133313626,
Dholera (Akru/Valinda) - CRM TEST. Graph confirms ACTIVE and Page 553642847833834.
Privacy URL is https://omanaprojects.com/privacy-policy. Contact Consent body:
“I agree that Omana Projects may contact me by phone, WhatsApp or email regarding
my property enquiry and site visit preferences. My personal information will be
handled according to the Omana Projects Privacy Policy.” Owner confirms required
checkbox; API legal_content returns body only, not checkbox/required configuration.
Rendered consent remains owner-confirmed, not agent browser verified.
Graph questions: email, full_name, phone_number, city, state only. Budget and visit
preference keys are supported when present; they are absent on this corrected form.
Ending URL returned by Graph is http://www.omanaprojects.com/; no asset is changed.
Contact/location/custom answers persist in existing lead fields/attribution and are
visible in the authorized Meta detail drawer. No collection or migration is added.
Page subscription remains prepared only under the latest request. TEST delivery
requires explicit Page subscription authorization and recorded synthetic IDs.

## Dashboard-origin receipt-only verification — 2026-12-08

Owner confirms Unpublished app and dashboard-only test webhook delivery restriction.
META_WEBHOOK_RECEIPT_ONLY=1 is accepted only with verified Preview TEST identity,
META_EXTERNAL_ENABLED=0, CRM email disabled, and an empty lead-ID allowlist.
The POST route validates the original-body App Secret signature, accepts only
bounded Page/leadgen samples, logs a generated receipt ID, UTC timestamp, payload
SHA-256, byte count and event count, then returns EVENT_RECEIVED. It never logs
payload values, Page/lead IDs, secrets or contact data, and never reaches the
inbox/database/Graph/ingestion path. Production and active-ingestion combinations
fail closed. This mode proves transport of Meta Dashboard samples only; it does
not establish real leadgen delivery eligibility or real-customer ingestion.
No valid signature is sent to this hosted receiver by local test scripts before
owner's Send to My Server action; local unit tests use a synthetic secret only.
