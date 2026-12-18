import test from 'node:test';
import assert from 'node:assert/strict';
import {brokerTtlPlan,brokerTtlPlanHash} from '../../lib/brokers/index-protection';

test('migration selects only broker-specific TTL indexes and requires exact review',()=>{
  const plan=brokerTtlPlan({
    'crm-brokers':[{name:'_id_',key:{_id:1}},{name:'invitationExpiresAt_1',key:{invitationExpiresAt:1},expireAfterSeconds:0}],
    'crm-broker-private':[{name:'tokenExpiresAt_1',key:{tokenExpiresAt:1},expireAfterSeconds:172800}],
    'users':[{name:'sessionExpiresAt_1',key:{sessionExpiresAt:1},expireAfterSeconds:0}],
  });
  assert.deepEqual(plan.map(index=>`${index.collection}/${index.name}`),['crm-broker-private/tokenExpiresAt_1','crm-brokers/invitationExpiresAt_1']);
  assert.match(brokerTtlPlanHash(plan),/^[a-f0-9]{64}$/);
  assert.notEqual(brokerTtlPlanHash(plan),brokerTtlPlanHash(plan.slice(1)));
  assert.throws(()=>brokerTtlPlan({'crm-brokers':[{name:'bad',key:{createdAt:1},expireAfterSeconds:'0'}]}));
});
