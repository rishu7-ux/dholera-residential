import {maxDocumentBytes} from '../../../../lib/brokers/document-limits';
import {readFile,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {approvedBrokerPolicy} from '../../../../lib/brokers/company-policy';
import {sha256} from '../../../../lib/brokers/document-security';
import {externalDocumentContext} from '../../../../lib/brokers/document-http';
import {privateHeaders as headers} from '../../../../lib/brokers/runtime';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request){try{
 await externalDocumentContext(request);const policy=approvedBrokerPolicy();if(!policy)throw Error();
 const root=await realpath(process.cwd()),file=await realpath(resolve(root,policy.officialForm.projectPath));if(!file.startsWith(root+sep)||!file.endsWith('.pdf'))throw Error();
 const bytes=await readFile(file);if(bytes.length>maxDocumentBytes||sha256(bytes)!==policy.officialForm.sha256)throw Error();
 return new Response(bytes,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Omana-Projects-Broker-Empanelment.pdf"'}});
 }catch{return Response.json({error:'The approved Broker Empanelment PDF is not available yet'},{status:503,headers})}}
