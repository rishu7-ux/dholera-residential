import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {prepareNoidaLocalStagingEnvironment} from '../lib/noida-staging-runtime.ts';

let stage='TEST Keychain';
try{
 const uri=new URL(execFileSync('/usr/bin/security',['find-generic-password','-s','noida-crm-test-uri-20261119','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim());
 stage='TEST identity guard';
 uri.searchParams.set('authSource','admin');uri.searchParams.set('w','majority');uri.searchParams.set('tls','true');
 Object.assign(process.env,prepareNoidaLocalStagingEnvironment({...process.env,NOIDA_LOCAL_STAGING_MODE:'1',MONGODB_URI:uri.toString(),PAYLOAD_SECRET:randomBytes(48).toString('hex'),NOIDA_SMTP_DELIVERY_ENABLED:'0',CRM_EMAIL_NOTIFICATIONS_ENABLED:'0',BROKER_TEST_EMAIL_ENABLED:'0'}));
 stage='synthetic TEST transaction';
 await import('../tests/brokers/cascade-deletion-test-database.integration.ts');
}catch(error){console.error('Synthetic TEST cascade deletion stopped at',stage,error.name,error.code||'');process.exitCode=1;}
