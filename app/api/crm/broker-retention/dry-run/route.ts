import {brokerContext} from '../../../../../lib/brokers/runtime';
import {handleBrokerRetentionDryRun} from '../../../../../lib/brokers/retention-dry-run';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

export async function GET(request:Request){return handleBrokerRetentionDryRun(request,brokerContext);}
