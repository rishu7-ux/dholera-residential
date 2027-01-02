<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Completed Reference Project

This project is the completed Dholera Residential website and serves as the reference implementation for the in-progress sibling project at `../../dholera-estate-2/`.

Unless a task explicitly targets this project, treat it as read-only. It may be inspected for page structure, shared component patterns, property-detail depth, enquiry handling, Payload CMS setup, images, and styling. Do not change it while implementing Estate 2 work, and do not copy residential property facts, collection names, routes, or branding into Estate 2 without adapting and verifying them.

When this project is explicitly changed, preserve its existing Next.js 16, React 19, Tailwind CSS 4, Payload CMS, MongoDB, and TypeScript architecture. Run `npm run lint` and `npm run build` from this directory before declaring broad changes complete.

# Deployment safety

- Before each feature, independently identify the deployment currently serving LIVE and its exact source commit. Never infer LIVE from local `main`, a Preview, or a prior report. Stop if identity cannot be verified.
- Preserve uncommitted work. Develop from the verified source in an isolated worktree and feature branch. Never commit directly to `main`.
- Use synthetic fixtures and an isolated TEST database for write tests. Verify database identity before connecting. Never bypass existing database guards or run migrations against Production during testing.
- Keep credentials out of Git, logs, test output, and client code. Check required configuration by name and scope without printing values.
- Run typecheck, lint, build, and relevant regression suites. A failed or missing required check blocks release; do not mark an unavailable check as passed.
- Require a protected TEST Preview, authenticated runtime identity check, reviewed diff, current restorable backup, compatible READY rollback, and explicit owner approval before any LIVE promotion.
- Do not automatically deploy or promote to Production. Platform controls must enforce this separately; this file and CI are guidance and evidence, not access control.
- After an approved deployment, perform read-only LIVE health and identity checks. Do not test destructive actions on real records. Stop and use only a verified compatible rollback if critical checks fail.
