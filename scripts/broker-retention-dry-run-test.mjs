import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {prepareNoidaLocalStagingEnvironment} from '../lib/noida-staging-runtime.ts';

try{
 const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
 uri.searchParams.set('authSource','admin');uri.searchParams.set('w','majority');uri.searchParams.set('tls','true');
 Object.assign(process.env,prepareNoidaLocalStagingEnvironment({...process.env,NOIDA_LOCAL_STAGING_MODE:'1',MONGODB_URI:uri.toString(),PAYLOAD_SECRET:randomBytes(48).toString('hex'),NOIDA_SMTP_DELIVERY_ENABLED:'0',CRM_EMAIL_NOTIFICATIONS_ENABLED:'0',BROKER_TEST_EMAIL_ENABLED:'0'}));
 await import('../tests/brokers/retention-dry-run-test-database.integration.ts');
}catch(error){console.error('Synthetic TEST Dry Run stopped:',error.name,error.code||'',String(error.message||'').replace(/mongodb\+srv:\/\/[^\s]+/g,'[redacted]'));process.exitCode=1;}
