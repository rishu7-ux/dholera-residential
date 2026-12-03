import {externalDocumentContext,boundedDocumentBody} from '../../../../lib/brokers/document-http';
import {listDocuments,uploadDocument} from '../../../../lib/brokers/document-store';
import {sameOrigin,privateHeaders as headers} from '../../../../lib/brokers/runtime';
import {assertDocumentCollectionEnabled} from '../../../../lib/brokers/documents';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request){try{const {state,principal,brokerId}=await externalDocumentContext(request);return Response.json({documents:await listDocuments(state,principal,brokerId)},{headers})}catch{return Response.json({error:'Registration documents unavailable'},{status:403,headers})}}
export async function POST(request:Request){
 if(!sameOrigin(request))return Response.json({error:'Same-origin required'},{status:403,headers});
 try{assertDocumentCollectionEnabled();const {state,principal,brokerId}=await externalDocumentContext(request),revision=request.headers.get('if-match');
 if(!revision||!/^\d+$/.test(revision))throw Error('Application revision required');
 const result=await uploadDocument(state,principal,brokerId,request.headers.get('x-document-kind')||'',await boundedDocumentBody(request),decodeURIComponent(request.headers.get('x-file-name')||''),request.headers.get('content-type')||'',Number(revision));
 return Response.json(result,{status:201,headers});}
 catch{return Response.json({error:'Document not accepted. Secure collection is disabled or validation failed.'},{status:409,headers})}
}
