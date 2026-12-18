import mongoose from 'mongoose';
import {brokerCollections,brokerTtlPlan,brokerTtlPlanHash} from '../lib/brokers/index-protection.ts';

const uri=process.env.BROKER_INDEX_REVIEW_URI;
const expectedHost=process.env.BROKER_INDEX_REVIEW_EXPECTED_HOST;
const expectedDb=process.env.BROKER_INDEX_REVIEW_EXPECTED_DB;
if(!uri||!expectedHost||!expectedDb)throw Error('Explicit URI, expected host and database are required');
const target=new URL(uri);
if(target.hostname!==expectedHost||decodeURIComponent(target.pathname.slice(1))!==expectedDb)throw Error('Database identity mismatch');
const apply=process.argv.includes('--apply');
const approval=process.argv.find(arg=>arg.startsWith('--plan-hash='))?.slice('--plan-hash='.length);
if(apply&&!/^[a-f0-9]{64}$/.test(approval||''))throw Error('Exact reviewed plan hash required for index removal');

const client=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:15000});
try{
  await client.connect();
  const db=client.db(expectedDb);
  const existing=new Set((await db.listCollections({}, {nameOnly:true}).toArray()).map(item=>item.name));
  const indexes={};
  for(const name of brokerCollections)indexes[name]=existing.has(name)?await db.collection(name).indexes():[];
  const plan=brokerTtlPlan(indexes),hash=brokerTtlPlanHash(plan);
  console.log(JSON.stringify({database:expectedDb,host:expectedHost,mode:apply?'apply':'read-only',plan,planHash:hash}));
  if(apply){
    if(hash!==approval)throw Error('Reviewed plan changed; no index removed');
    for(const item of plan){
      const current=(await db.collection(item.collection).indexes()).find(index=>index.name===item.name);
      if(!current||Number(current.expireAfterSeconds)!==item.expireAfterSeconds||JSON.stringify(current.key)!==JSON.stringify(item.key))throw Error('Broker TTL index changed; stop for review');
      await db.collection(item.collection).dropIndex(item.name);
      console.log(JSON.stringify({removedBrokerTtlIndex:{collection:item.collection,name:item.name}}));
    }
    for(const name of brokerCollections){
      if(!existing.has(name))continue;
      if(brokerTtlPlan({[name]:await db.collection(name).indexes()}).length)throw Error('Broker TTL index remains');
    }
  }
}finally{await client.close();}
