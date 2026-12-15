# Broker invitation correction — isolated verification

Baseline: `ccfc9fb`, associated with recorded LIVE deployment `dpl_FqZNGpEQ2HfGdE8wsZqYN9JJVxVX`. Read-only Vercel inspection on 15 December 2026 confirmed that deployment remains READY and serves the domain. No Production configuration or data was changed.

`POST /api/crm/brokers/:id` now accepts action `edit-resend`, the current numeric revision, and strict `details` containing name, email and phone. It uses existing broker authentication/scope, unique contact indexes, invitation generation, 72-hour expiry and mail delivery. Salespersons must also remain the assigned salesperson. Team Leaders retain the server-resolved authorized team scope. Registered and all other completed states are rejected.

The broker and its private registration record are updated transactionally; status returns to Invited, old invitation/OTP/session hashes are invalidated and one-minute resend cooldown is shared with existing resend. Saved draft contact fields are synchronized while other fields/documents are preserved; previous consent is cleared and must be given again. Assignment, office, team, immutable inviter, IDs and linked records are not changed. Audit retains actor, role, timestamp and changed field names, without corrected contact values or credentials. Unique indexes and revision checks protect concurrent requests. SMTP is outside the transaction; failed delivery remains recorded on the existing application and can be retried after cooldown. Delivery failure uses a safe, explicit message rather than leaking SMTP diagnostics.

The modal is available for Invited/In Progress brokers, prefills the three permitted fields, shows delivery result and errors, and refreshes the list/history after a saved change. It follows existing modal/form styles and keyboard behavior. The existing separate Resend and Delete actions are retained.

## Results

- Approved isolated Atlas TEST identity was checked before writes. Captured delivery only; external email and automatic deletion OFF.
- 22 database scenario groups PASS across Noida and Ahmedabad: contact corrections; existing ID, owner and scope; old credentials; preserved draft/documents; sanitized audit; cooldown; other salesperson/cross-team/cross-office denial; Team Leader; Super Admin; mail failure/retry; concurrent single winner; duplicate contacts; corrected registration and automatic Broker ID; Registered rejection; legal-hold/deletion permissions and eligible disposable deletion.
- Exact-ID synthetic cleanup passed, including created offices and their Broker ID counters. No existing accounts or leads were changed.
- 2 focused input-validation and modal-render tests PASS.
- Existing invitation/OTP recovery integration passed for both offices with exact-ID cleanup.
- TypeScript and changed-file ESLint PASS. Scoped diff whitespace checks PASS.
- Isolated webpack build PASS using exact lockfile Next.js 16.4.5 and Payload 3.90.2, with a non-fatal compiled-with-warnings notice. No dependency changes were made. The preliminary cache build used older packages and is not the final build evidence.
- The old unlink/delete integration was attempted but could not find its pre-existing TEST team. It is not claimed PASS; self-contained affected deletion checks above passed instead.

## Remaining verification and release

No hosted deployment or authenticated browser check has been performed for this change. Before Production approval, verify modal layout, corrected email delivery using an approved recipient, error/retry messages, list refresh and authorized role views in isolated Preview. Current tests capture email and exercise scoped backend services; they are not evidence of new real SMTP delivery or authenticated hosted UI verification.

No schema migration or new collection is required. Preserve all five broker settings and the existing Production encryption key in any future deployment. Keep automatic deletion OFF. Retain current healthy LIVE as rollback; follow the approved manual deployment safety policy and obtain explicit Production deployment/promotion authorization.
