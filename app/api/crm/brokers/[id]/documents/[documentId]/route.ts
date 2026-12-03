import {privateHeaders as headers} from '../../../../../../../lib/brokers/runtime';
import {staffDocumentContext} from '../../../../../../../lib/brokers/document-http';
import {readDocument} from '../../../../../../../lib/brokers/document-store';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request,context:{params:Promise<{id:string;documentId:string}>}){
 try{const {state,principal}=await staffDocumentContext(request),{id,documentId}=await context.params;const doc=await readDocument(state,principal,id,documentId,new URL(request.url).searchParams.get('disposition')==='inline'?'inline':'attachment');if(!doc)throw Error();return new Response(new Uint8Array(doc.bytes),{headers:doc.headers})}
 catch{return Response.json({error:'Document unavailable or access denied'},{status:403,headers})}
}
