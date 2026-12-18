import {createHash} from 'node:crypto';

// These collections hold broker records or their registration and audit history.
export const brokerCollections = [
  'crm-brokers',
  'crm-broker-private',
  'crm-broker-activities',
  'crm-broker-documents',
  'crm-broker-counters',
] as const;

export type BrokerTtlIndex = {collection:string;name:string;key:Record<string,number>;expireAfterSeconds:number};

export function brokerTtlPlan(indexes:Record<string,Array<Record<string,unknown>>>):BrokerTtlIndex[]{
  return brokerCollections.flatMap(collection=>(indexes[collection]||[]).flatMap(index=>{
    if(!Object.prototype.hasOwnProperty.call(index,'expireAfterSeconds'))return [];
    const seconds=index.expireAfterSeconds;
    if(typeof index.name!=='string'||index.name==='_id_'||!Number.isInteger(seconds)||Number(seconds)<0||!index.key||typeof index.key!=='object')throw Error('Unrecognized broker TTL index; review manually');
    return [{collection,name:index.name,key:index.key as Record<string,number>,expireAfterSeconds:Number(seconds)}];
  })).sort((a,b)=>`${a.collection}/${a.name}`.localeCompare(`${b.collection}/${b.name}`));
}

export function brokerTtlPlanHash(plan:BrokerTtlIndex[]):string{
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}
