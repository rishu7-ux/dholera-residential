import { resolveNoidaStagingMongoUri } from '../noida-staging-runtime';
import { isOtpFormId } from './meta-otp-candidate-mapping';
import { dynamicMetaAdmissionStart } from './meta-dynamic-flow';

type Environment = Record<string, string | undefined>;

/** The queue worker is distinct from Meta form polling. Both gates fail closed. */
export function metaQueueWorkerEnabled(env: Environment, now = Date.now()): boolean {
  if (env.META_EXTERNAL_ENABLED !== '1' || env.META_QUEUE_WORKER_ENABLED !== '1' ||
      env.META_WEBHOOK_RECEIPT_ONLY === '1') return false;
  if (env.META_DYNAMIC_FORMS_ENABLED === '1') return dynamicMetaAdmissionStart(env, now) !== null;

  if (env.VERCEL_ENV === 'production') {
    return env.META_PRODUCTION_INGESTION_ENABLED === '1' &&
      env.VERCEL === '1' && env.VERCEL_PROJECT_ID === 'prj_BaMZLgjsftAewYTezNLEV0zG5v7A' &&
      env.META_TEST_ONLY === undefined && env.META_TEST_LEAD_IDS === undefined &&
      env.META_TEST_DYNAMIC_ADMISSION === undefined;
  }

  if (env.VERCEL_ENV !== 'preview' || env.META_TEST_INGESTION_ENABLED !== '1' ||
      env.META_TEST_ONLY !== '1' || env.CRM_EMAIL_NOTIFICATIONS_ENABLED !== '0' ||
      !isOtpFormId(env.META_TEST_ADMISSION_FORM_ID || '')) return false;

  try { resolveNoidaStagingMongoUri(env); } catch { return false; }
  const start = Date.parse(env.META_TEST_NOT_BEFORE || '');
  const end = Date.parse(env.META_TEST_ADMISSION_EXPIRES_AT || '');
  return Number.isFinite(start) && Number.isFinite(end) &&
    end > start && end - start <= 48 * 60 * 60 * 1000 && now >= start && now <= end;
}
