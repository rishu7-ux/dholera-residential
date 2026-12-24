# Separate Production database identity diagnostic

This branch adds `POST /api/internal/meta-production-identity`. It does not change the existing `CRON_SECRET` route, cron job, callback, ingestion, notification, polling, or CRM logic. The endpoint is unavailable by default and is restricted to the verified Production project and its direct deployment hostname. It accepts a separate bearer token for at most 15 minutes, checks that Meta ingestion, worker and notifications remain off, validates the configured MongoDB URI against the verified Production SRV host and database name, then makes one MongoDB `ping` request. It reads no collection and returns only `PASS` or `FAIL`.

## Configuration requiring separate approval

For a protected, unaliased Production-environment staging deployment of the exact approved commit, add these three Production-scoped variables to the existing Vercel project immediately before deployment. Vercel applies new environment values to future deployments, not the current LIVE deployment. Keep the diagnostic window short and avoid any other Production deployment while they exist.

| Variable | Required setting |
| --- | --- |
| `META_PROD_IDENTITY_ENABLED` | `1` for the diagnostic deployment only; otherwise unset |
| `META_PROD_IDENTITY_TOKEN` | New independent random base64url credential, at least 43 characters, stored securely; never reuse cron, TEST, backup or bypass credentials |
| `META_PROD_IDENTITY_EXPIRES_AT` | UTC timestamp with millisecond precision, no more than 15 minutes after the request |

The existing Production `MONGODB_URI` remains attached only through the Production environment. The expected host (`dholera.wfgzru7.mongodb.net`) and database (`test`) are fixed in the diagnostic code; no matching values can be supplied by a caller. `VERCEL`, `VERCEL_ENV`, `VERCEL_PROJECT_ID` and `VERCEL_URL` are platform-provided. Do not configure these diagnostic values in Preview or copy the Production database credential into TEST. Keep `META_EXTERNAL_ENABLED`, `META_PRODUCTION_INGESTION_ENABLED`, `META_QUEUE_WORKER_ENABLED` and `META_CRM_EMAIL_NOTIFICATIONS_ENABLED` disabled. Leave `CRON_SECRET` unchanged.

Before staging, reverify the current LIVE target, a fresh restorable encrypted backup, and a READY compatible rollback. Confirm that the staging deployment is unaliased and does not become the scheduled-job target. Invoke the direct protected deployment URL through an approved authenticated access path, with the independent token in the Authorization header. Do not record the token, URI, or response headers containing credentials. Verify `PASS`, then verify expiration returns 404. Remove the three diagnostic variables from the Production environment after the check. A staged deployment with an expired token remains inert even if its environment snapshot persists.

This diagnostic proves only the database identity and ping for that staged deployment. It does not prove genuine paid-ad lead retrieval, resolve the Vercel bypass revocation finding, or approve Production Meta ingestion.

Vercel references: [staged Production deployments](https://vercel.com/docs/cli/deploying-from-cli#deploying-a-staged-production-build), [environment-variable deployment behavior](https://vercel.com/docs/environment-variables/managing-environment-variables), and [skip-domain protection](https://vercel.com/docs/cli/deploy#skip-domain).
