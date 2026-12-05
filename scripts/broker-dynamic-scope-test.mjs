import {execFileSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {resolveNoidaStagingMongoUri} from "../lib/noida-staging-runtime.ts";
const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
uri.searchParams.set('authSource','admin');uri.searchParams.set('w','majority');uri.searchParams.set('tls','true');
Object.assign(process.env,{MONGODB_URI:uri.toString(),PAYLOAD_SECRET:randomBytes(48).toString('hex'),VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',NOIDA_STAGING_MODE:'1',NOIDA_STAGING_PROJECT_ID:'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',NOIDA_SMTP_DELIVERY_ENABLED:'0',CRM_EMAIL_NOTIFICATIONS_ENABLED:'0',BROKER_EMAIL_DELIVERY_ENABLED:'0',BROKER_TEST_EMAIL_ENABLED:'0',BROKER_AUTO_DELETE_ENABLED:'0'});
resolveNoidaStagingMongoUri(process.env);
await import('../tests/brokers/dynamic-scope.integration.ts');
