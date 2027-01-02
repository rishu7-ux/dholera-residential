# Omana deployment safety checklist

Record evidence for the exact candidate deployment. Missing evidence means BLOCKED.

1. **Source:** LIVE domain deployment ID, READY state, exact Git SHA and source archive digest; candidate branch, commit, clean reviewable diff. Compare against current LIVE immediately before work and release.
2. **Isolation:** protected Preview; TEST-only database identity verified from the deployed runtime; synthetic data only; no Production write credentials in Preview.
3. **Code:** TypeScript, ESLint, build, security, and relevant CRM/CMS/website regression suites pass for the exact commit. Record CI run IDs and failures.
4. **Configuration:** required variable names and scopes present; no secret values in evidence; disabled Meta ingestion, polling, and notifications remain disabled unless separately approved; broker auto deletion remains off.
5. **Data:** fresh encrypted Production backup and isolated restore verification; baseline counts and IDs gathered read-only; no migration or record changes unless separately approved.
6. **Rollback:** select a READY, schema-compatible deployment; confirm its identity and rollback procedure without overwriting data.
7. **Approval:** obtain explicit owner approval for the specific candidate and action. Verify GitHub/Vercel release controls independently; do not treat CI success as approval.
8. **After release:** verify LIVE deployment ID, login, dashboards, broker/lead APIs, CMS/blog/media/redirects, permissions, record counts, and disabled jobs read-only. Record result and rollback decision.

The local `scripts/release/verify-evidence.mjs` validates an evidence document but cannot grant deployment permission or replace platform enforcement.
