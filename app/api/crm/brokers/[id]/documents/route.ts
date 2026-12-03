import {privateHeaders as headers,sameOrigin} from '../../../../../../lib/brokers/runtime';
import {staffDocumentContext} from '../../../../../../lib/brokers/document-http';
import {listDocuments} from '../../../../../../lib/brokers/document-store';
export const runtime='nodejs';export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,context:Context){
 try{const {state,principal}=await staffDocumentContext(request),{id}=await context.params;return Response.json({documents:await listDocuments(state,principal,id)},{headers})}
 catch{return Response.json({error:'Document access denied or secure collection is not enabled'},{status:403,headers})}
}
/** Documents are viewed securely; no separate manual verification workflow. */
export async function POST(request:Request){
 if(!sameOrigin(request))return Response.json({error:'Same-origin required'},{status:403,headers});
 return Response.json({error:'Separate document verification is not part of broker registration'},{status:403,headers});
}
