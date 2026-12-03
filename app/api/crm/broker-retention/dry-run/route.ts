import {retentionReportContext} from '../../../../../lib/brokers/retention-report-context';
import {handleBrokerRetentionDryRun} from '../../../../../lib/brokers/retention-dry-run';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

export async function GET(request:Request){return handleBrokerRetentionDryRun(request,retentionReportContext);}
