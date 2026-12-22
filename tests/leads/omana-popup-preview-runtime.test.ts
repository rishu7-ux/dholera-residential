import assert from "node:assert/strict";
import test from "node:test";

import { resolveNoidaStagingMongoUri } from "../../lib/noida-staging-runtime.ts";

const testUri = "mongodb+srv://rishu_db_user:fixture-password@cluster0.oqcardp.mongodb.net/omana-phase5-test-2?authSource=admin&tls=true";
const preview = {
  OMANA_POPUP_TEST_MODE: "1",
  VERCEL: "1",
  VERCEL_ENV: "preview",
  VERCEL_PROJECT_ID: "prj_BaMZLgjsftAewYTezNLEV0zG5v7A",
  NOIDA_SMTP_DELIVERY_ENABLED: "0",
  CRM_EMAIL_NOTIFICATIONS_ENABLED: "0",
  NOIDA_ASSIGNMENT_EMAIL_ENABLED: "0",
  BROKER_EMAIL_DELIVERY_ENABLED: "0",
  PAYLOAD_SECRET: "test-payload-secret-with-at-least-32-chars",
  OMANA_INGEST_SECRET: "test-ingest-secret-with-at-least-32-chars",
  MONGODB_URI: testUri,
};

test("accepts only the original isolated popup TEST target in the verified CMS Preview", () => {
  assert.equal(resolveNoidaStagingMongoUri(preview), testUri);
});

test("rejects another database, host, user, and weakened TLS", () => {
  for (const uri of [
    testUri.replace("omana-phase5-test-2", "test"),
    testUri.replace("cluster0.oqcardp.mongodb.net", "cluster0.zshxfui.mongodb.net"),
    testUri.replace("rishu_db_user", "other_user"),
    testUri.replace("tls=true", "tls=false"),
  ]) {
    assert.throws(() => resolveNoidaStagingMongoUri({ ...preview, MONGODB_URI: uri }));
  }
});

test("rejects Production identity, mixed staging modes, delivery, and missing secrets", () => {
  for (const env of [
    { VERCEL_ENV: "production" },
    { VERCEL_PROJECT_ID: "another-project" },
    { NOIDA_STAGING_MODE: "1" },
    { NOIDA_SMTP_DELIVERY_ENABLED: "1" },
    { CRM_EMAIL_NOTIFICATIONS_ENABLED: "1" },
    { PAYLOAD_SECRET: undefined },
    { OMANA_INGEST_SECRET: undefined },
    { NODE_TLS_REJECT_UNAUTHORIZED: "0" },
  ]) {
    assert.throws(() => resolveNoidaStagingMongoUri({ ...preview, ...env }));
  }
});

test("keeps the existing Production identity path separate", () => {
  const productionUri = "mongodb+srv://example.invalid/test";
  assert.equal(resolveNoidaStagingMongoUri({
    VERCEL: "1", VERCEL_ENV: "production",
    VERCEL_PROJECT_ID: "prj_BaMZLgjsftAewYTezNLEV0zG5v7A",
    MONGODB_URI: productionUri,
  }), productionUri);
});

test("keeps the existing CRM staging identity path separate", () => {
  const stagingUri = "mongodb+srv://noida_stage_app:fixture-password@cluster0.zshxfui.mongodb.net/omana-phase5-crm-stage-20261017a?authSource=admin&tls=true";
  assert.equal(resolveNoidaStagingMongoUri({
    VERCEL: "1", VERCEL_ENV: "preview",
    VERCEL_PROJECT_ID: "prj_BaMZLgjsftAewYTezNLEV0zG5v7A",
    NOIDA_STAGING_MODE: "1",
    NOIDA_STAGING_PROJECT_ID: "prj_BaMZLgjsftAewYTezNLEV0zG5v7A",
    NOIDA_SMTP_DELIVERY_ENABLED: "0",
    MONGODB_URI: stagingUri,
  }), stagingUri);
});
