import {getPayload} from 'payload';
import config from '../../payload.config';
import {brokerDatabaseIdentityMode} from './deployment-policy';
import type {BrokerActor} from './policy';

/** Uses existing Payload authentication and connection. No workflow gate or mutation. */
export async function retentionReportContext(request:Request){
 if(!brokerDatabaseIdentityMode(process.env))throw Error('Verified database identity required');
 const payload=await getPayload({config});
 const {user}=await payload.auth({headers:request.headers});
 if(!user)return null;
 const db=payload.db.connection?.db;
 if(!db)throw Error('Database unavailable');
 return {actor:user as BrokerActor,db};
}
