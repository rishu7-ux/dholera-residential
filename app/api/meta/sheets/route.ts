import {handleSheetsRequest} from '../../../../lib/crm/meta-sheets';
import {ingestVerifiedMetaLead} from '../../../../lib/crm/meta-internal';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request){return handleSheetsRequest(request,process.env,ingestVerifiedMetaLead)}
