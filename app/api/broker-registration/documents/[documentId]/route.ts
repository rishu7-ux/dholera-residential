import {externalDocumentContext} from '../../../../../lib/brokers/document-http';
import {readDocument,removeDocument} from '../../../../../lib/brokers/document-store';
import {sameOrigin,privateHeaders as headers} from '../../../../../lib/brokers/runtime';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request,context:{params:Promise<{documentId:string}>}){try{const {state,principal,brokerId}=await externalDocumentContext(request),{documentId}=await context.params;const doc=await readDocument(state,principal,brokerId,documentId,new URL(request.url).searchParams.get('disposition')==='inline'?'inline':'attachment');if(!doc)throw Error();return new Response(new Uint8Array(doc.bytes),{headers:doc.headers})}catch{return Response.json({error:'Document unavailable or access denied'},{status:403,headers})}}

export async function DELETE(request:Request,context:{params:Promise<{documentId:string}>}){
 if(!sameOrigin(request))return Response.json({error:'Same-origin required'},{status:403,headers});
 try{const {state,principal,brokerId}=await externalDocumentContext(request),{documentId}=await context.params,revision=request.headers.get('if-match');if(!revision||!/^\d+$/.test(revision))throw Error();await removeDocument(state,principal,brokerId,documentId,Number(revision));return Response.json({ok:true},{headers})}catch{return Response.json({error:'Document could not be removed. Refresh the registration and try again.'},{status:409,headers})}
}
