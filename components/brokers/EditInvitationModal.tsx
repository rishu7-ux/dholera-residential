'use client';
import {useEffect,useRef,useState} from 'react';
import {LuMail} from 'react-icons/lu';
type Target={_id:string;name:string;email?:string;phone?:string;revision:number};
export default function EditInvitationModal({broker,onClose,onSaved}:{broker:Target;onClose:()=>void;onSaved:(message:string)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(broker.revision);
 const dialog=useRef<HTMLDivElement>(null);
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;return()=>previous?.focus()},[]);
 return <div className="broker-delete-overlay"><div ref={dialog} className="broker-delete-dialog broker-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="broker-edit-title" onKeyDown={e=>{
  if(e.key==='Escape'&&!busy)onClose();
  if(e.key==='Tab'){const nodes=dialog.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)');if(!nodes?.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}
 }}><h2 id="broker-edit-title">Edit &amp; Resend Invitation</h2><p>Save corrected details and send a fresh invitation. Previous links, OTPs and registration sessions will expire.</p>
 <form className="crm-manual-form" onSubmit={async e=>{e.preventDefault();if(busy)return;const fields=new FormData(e.currentTarget);setBusy(true);setError('');try{
  const response=await fetch(`/api/crm/brokers/${broker._id}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'edit-resend',revision,details:Object.fromEntries(fields)})});
  const result=await response.json();
  if(result.saved){setRevision(result.revision);onSaved(result.message);if(response.ok){onClose();return}}
  if(!response.ok)throw Error(result.error||result.message||'Invitation could not be updated. Refresh and try again.');
 }catch(e){setError(e instanceof Error?e.message:'Invitation could not be updated.')}finally{setBusy(false)}}}>
 <div className="broker-edit-fields">{([{name:'name',label:'Broker Name',type:'text',value:broker.name,max:120},{name:'email',label:'Email Address',type:'email',value:broker.email||'',max:254},{name:'phone',label:'Phone Number',type:'tel',value:broker.phone||'',max:20}]).map((field,index)=><label key={field.name}>{field.label}<input name={field.name} type={field.type} maxLength={field.max} defaultValue={field.value} required autoFocus={index===0} disabled={busy}/></label>)}</div>
 {error&&<p className="broker-delete-error" role="alert">{error}</p>}
 <div className="broker-delete-dialog__actions"><button type="button" className="crm-button crm-button--secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="crm-button crm-button--primary" disabled={busy}><LuMail/>{busy?'Saving & resending…':'Save & Resend'}</button></div></form></div></div>;
}
