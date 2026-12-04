# Deployment safety gate

Production releases use a staged Production deployment with the LIVE alias unchanged. The controlled promotion entry point is `node scripts/release/deployment-safety.mjs verify <evidence.json>` followed by `node scripts/release/deployment-safety.mjs promote <evidence.json>`.

The evidence file must refer to the exact READY deployment, 40-character Git commit, sealed archive SHA-256, and currently aliased rollback deployment. Every key in `requiredChecks` must be `PASS`, including authenticated Broker Overview, lists, original inviter attribution, registered broker options, and both office role scopes. `verifiedAtUTC` must be no more than one hour old. A missing, failed, or unverified check blocks promotion. The script rechecks Vercel identity, readiness, source archive metadata, rollback metadata, and the LIVE alias before changing traffic. It verifies the alias afterward. The evidence contains no credentials or customer data.

The CI workflow tests the gate's fail-closed behavior. **Organization enforcement is still needed:** make the `Deployment safety / release-gate-regression` check required in the repository ruleset and enable a required Vercel Deployment Check for Production. Until those settings are enabled, a person with direct Vercel promotion privileges can bypass the script. Do not claim platform-wide enforcement from this repository code alone.

Keep the previous READY deployment available for rollback. Never put the MongoDB URI, encryption key, OTP, cookie, or real broker data in release evidence.
