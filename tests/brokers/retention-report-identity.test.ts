import test from 'node:test';
import assert from 'node:assert/strict';
import {brokerDatabaseIdentityMode,brokerDeploymentMode} from '../../lib/brokers/deployment-policy';
const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_PROJECT_ID:'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',MONGODB_URI:'mongodb+srv://fixture:fixture@dholera.wfgzru7.mongodb.net/test?tls=true'};
test('report identity permits disabled registration without opening broker workflow',()=>{
 assert.equal(brokerDatabaseIdentityMode(env),'production');
 assert.equal(brokerDeploymentMode(env),null);
 assert.equal(brokerDeploymentMode({...env,BROKER_REGISTRATION_ENABLED:'1'}),'production');
});
test('report rejects wrong project, database, hostname and unsafe TLS',()=>{
 for(const overrides of [{VERCEL_PROJECT_ID:'wrong'},{MONGODB_URI:env.MONGODB_URI.replace('/test','/wrong')},{MONGODB_URI:env.MONGODB_URI.replace('dholera.wfgzru7','wrong')},{MONGODB_URI:env.MONGODB_URI.replace('tls=true','tls=false')},{NODE_TLS_REJECT_UNAUTHORIZED:'0'}])assert.equal(brokerDatabaseIdentityMode({...env,...overrides}),null);
});
