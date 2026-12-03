'use client';
import {useEffect,useState} from 'react';
import {LuFileText,LuDownload,LuUpload,LuEye,LuTrash2} from 'react-icons/lu';
import {brokerDocumentCatalog} from '../../lib/brokers/document-catalog';
import {acceptedDocumentTypes,documentLimitLabel,documentSizeAllowed} from '../../lib/brokers/document-limits';
type Document={_id:string;kind:string;originalName?:string;scanStatus:string;createdAt?:string};
type Props={mode:'external'|'staff';securityMode?:'scanned'|'validated-unscanned'|null;brokerId?:string;revision:number;enabled:boolean;policyReady:boolean;required:string[];optional?:string[];formAvailable:boolean;readOnly?:boolean;beforeUpload?:()=>Promise<number>;onChanged:()=>Promise<void>};
export default function BrokerDocumentPanel({mode,securityMode='scanned',brokerId,revision,enabled,policyReady,required,optional=[],formAvailable,readOnly=false,beforeUpload,onChanged}:Props){
 const[docs,setDocs]=useState<Document[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState<number|null>(null),[refresh,setRefresh]=useState(0);
 const endpoint=mode==='external'?'/api/broker-registration/documents':`/api/crm/brokers/${encodeURIComponent(brokerId||'')}/documents`;
 useEffect(()=>{if(!enabled)return;const controller=new AbortController();void fetch(endpoint,{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error);setDocs(data.documents)}).catch(e=>{if(!controller.signal.aborted)setMessage(e instanceof Error?e.message:'Documents unavailable')});return()=>controller.abort()},[endpoint,enabled,refresh,revision]);
 async function upload(file:File,kind:string){
  if(!enabled||busy||readOnly)return;if(!documentSizeAllowed(file.size)||!acceptedDocumentTypes.split(',').includes(file.type)){setMessage(`Select a PDF, JPG or PNG file up to ${documentLimitLabel}.`);return}
  setBusy(true);setMessage('');setProgress(0);
  try{
   const currentRevision=beforeUpload?await beforeUpload():revision;
   const data=await new Promise<{scanStatus:string}>((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('POST',endpoint);xhr.setRequestHeader('Content-Type',file.type);xhr.setRequestHeader('X-Document-Kind',kind);xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));xhr.setRequestHeader('If-Match',String(currentRevision));xhr.timeout=120000;
    xhr.upload.onprogress=e=>{if(e.lengthComputable)setProgress(Math.round(e.loaded/e.total*100))};
    xhr.onload=()=>{try{const result=JSON.parse(xhr.responseText);if(xhr.status<200||xhr.status>=300)throw Error(result.error||'Upload failed');resolve(result)}catch(e){reject(e)}};
    xhr.onerror=()=>reject(Error('Upload connection failed. Refresh before retrying.'));xhr.ontimeout=()=>reject(Error('Document processing timed out. Refresh before retrying.'));xhr.send(file);
   });
   setMessage(data.scanStatus==='unscanned'?'Uploaded and file-validated. NOT malware scanned.':data.scanStatus==='clean'?'Uploaded and scanned securely.':'Security checks did not pass. Replace or remove this file before submission.');setRefresh(v=>v+1);await onChanged();
  }catch(e){setMessage(e instanceof Error?e.message:'Upload unavailable')}finally{setBusy(false);setProgress(null)}
 }
 async function remove(document:Document){
  if(!enabled||busy||readOnly||mode!=='external')return;setBusy(true);
  try{const r=await fetch(`${endpoint}/${encodeURIComponent(document._id)}`,{method:'DELETE',headers:{'If-Match':String(revision)}});const data=await r.json();if(!r.ok)throw Error(data.error);setMessage('Document removed from this registration.');setRefresh(v=>v+1);await onChanged()}catch(e){setMessage(e instanceof Error?e.message:'Removal unavailable')}finally{setBusy(false)}
 }
 const complete=required.filter(kind=>docs.some(d=>d.kind===kind&&['clean','unscanned'].includes(d.scanStatus))).length;
 return <section aria-label="Broker supporting documents" className="broker-supporting-documents"><h3>Supporting Documents</h3>{securityMode==='validated-unscanned'&&<p role="note" className="broker-document-disclosure">Documents are encrypted but are not scanned for malware.</p>}<p>{required.length?'PDF, JPG or PNG files':'Optional PDF, JPG or PNG files'} · Maximum {documentLimitLabel} per file.{!required.length&&' Upload only documents you choose to provide.'}</p>
 {enabled&&policyReady&&<p className="broker-document-completion">{required.length?`${complete}/${required.length} required uploaded`:`${docs.filter(d=>optional.includes(d.kind)).length}/${optional.length} optional uploaded`}</p>}
 {!enabled&&mode==='external'&&<p role="status" className="broker-document-availability">{readOnly?'Document access is temporarily unavailable.':!policyReady?'Registration is temporarily unavailable until the privacy policy is restored.':securityMode?'Agree to the privacy notice to upload optional documents.':'Document uploads are temporarily unavailable. You can still submit registration without documents.'}</p>}
 {mode==='external'&&formAvailable&&required.includes('signed-form')&&<a download href="/api/broker-registration/empanelment-form" className="crm-button crm-button--secondary"><LuDownload/> Download Empanelment Form</a>}
 <div className="broker-document-grid">{brokerDocumentCatalog.filter(item=>mode==='staff'||required.includes(item.kind)||optional.includes(item.kind)).map(item=>{const document=docs.find(d=>d.kind===item.kind),applicable=policyReady&&(required.includes(item.kind)||optional.includes(item.kind));return <div key={item.kind} className="broker-document-card"><LuFileText aria-hidden="true"/><div><h4>{item.label}</h4><p>{item.hint}</p><span className="broker-badge">{!policyReady?'Applicability awaiting policy':!applicable?'Not applicable':document?(document.scanStatus==='unscanned'?'Uploaded — NOT malware scanned':document.scanStatus==='clean'?'Uploaded — scanned':'Upload pending security checks'):(required.includes(item.kind)?'Required — not uploaded':'Optional — not uploaded')}</span>
 {document&&<><p className="broker-document-filename">{document.originalName||'Previously uploaded document'}</p>{document.createdAt&&<time dateTime={document.createdAt}>{new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(document.createdAt))} IST</time>}</>}
 {mode==='external'&&!readOnly&&<label className="broker-document-upload"><LuUpload/> {document?'Replace document':'Upload document'}<input aria-label={`Upload ${item.label}`} type="file" accept={acceptedDocumentTypes} disabled={!enabled||!applicable||busy} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void upload(file,item.kind)}}/></label>}
 {enabled&&document&&['clean','unscanned'].includes(document.scanStatus)&&<div className="broker-document-actions"><a target="_blank" rel="noopener noreferrer" className="crm-button crm-button--secondary" href={`${endpoint}/${encodeURIComponent(document._id)}?disposition=inline`} onClick={e=>{if(document.scanStatus==='unscanned'&&!window.confirm('This document is not malware scanned. Open only on a patched, protected device. Continue?'))e.preventDefault()}}><LuEye/> Secure View</a><a download className="crm-button crm-button--secondary" href={`${endpoint}/${encodeURIComponent(document._id)}`} onClick={e=>{if(document.scanStatus==='unscanned'&&!window.confirm('This document is not malware scanned. Download only to a patched, protected device. Continue?'))e.preventDefault()}}><LuDownload/> Secure Download</a></div>}
 {mode==='external'&&enabled&&!readOnly&&document&&<button type="button" disabled={busy} className="crm-button crm-button--secondary" onClick={()=>void remove(document)}><LuTrash2/> Remove</button>}
 </div></div>})}</div>{progress!==null&&<div role="status"><progress max={100} value={progress} aria-label="Document upload progress"/> {progress}% {progress===100?securityMode==='validated-unscanned'?'— validating file':'— awaiting security scan':''}</div>}{message&&<p role="status">{message}</p>}</section>;
}
