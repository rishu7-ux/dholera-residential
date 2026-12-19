'use client';
import React,{useEffect,useRef} from 'react';
export type DeleteConfirmationValues={confirmation:string;reason:string;disposable:boolean};
export function deleteConfirmationValid(confirmation:string,reason:string){return confirmation.trim()==='DELETE'&&reason.trim().length>=10&&reason.length<=500;}
export function deleteConfirmationError(values:DeleteConfirmationValues,entity:'lead'|'broker'='lead'){
 if(values.confirmation.trim()!=='DELETE')return 'Type DELETE in capital letters to confirm.';
 if(values.reason.trim().length<10||values.reason.length>500)return 'Enter a reason of 10–500 characters, excluding surrounding spaces.';
 if(entity==='broker'&&!values.disposable)return 'Confirm that this broker is a junk, fake or test record.';
 return '';
}
type Props={entity?:'lead'|'broker';name:string;busy:boolean;error:string;onCancel:()=>void;onConfirm:(values:DeleteConfirmationValues)=>void;onValidationError:(message:string)=>void};
export function PermanentLeadDeleteForm(props:Props){
 return <form noValidate onSubmit={event=>{
  event.preventDefault();if(props.busy)return;
  // Browser autofill and password managers can update DOM values without React change events.
  const data=new FormData(event.currentTarget),text=(name:string)=>typeof data.get(name)==='string'?data.get(name) as string:'';
  const values={confirmation:text('confirmation'),reason:text('reason'),disposable:data.get('disposable')==='on'};
  const error=deleteConfirmationError(values,props.entity);if(error){props.onValidationError(error);return;}
  props.onConfirm({...values,confirmation:values.confirmation.trim(),reason:values.reason.trim()});
 }}>
  <h3 id="lead-delete-title">Permanently delete {props.entity||'lead'}?</h3>
  <p id="lead-delete-description">Delete <strong>{props.name}</strong> from the Recycle Bin. You cannot restore this {props.entity||'lead'} afterward. {props.entity==='broker'?'Brokers with linked leads, retained documents or protected retention cannot be permanently deleted. Audit history will remain.':'Its linked broker and audit history will remain.'}</p>
  <label htmlFor="lead-delete-confirmation">Type DELETE to confirm</label>
  <input id="lead-delete-confirmation" name="confirmation" autoComplete="off" spellCheck={false} defaultValue="" required disabled={props.busy} aria-describedby="lead-delete-help"/>
  <label htmlFor="lead-delete-reason">Reason for permanent deletion</label>
  <textarea id="lead-delete-reason" name="reason" defaultValue="" minLength={10} maxLength={500} required disabled={props.busy} aria-describedby="lead-delete-help"/>
  <p id="lead-delete-help">Type DELETE in capital letters and enter a reason of 10–500 characters.{props.entity==='broker'?' Also confirm the junk, fake or test classification below.':''} Click Delete permanently to validate and submit.</p>
  {props.entity==='broker'&&<label className="crm-recycle__classification"><input type="checkbox" name="disposable" defaultChecked={false} required disabled={props.busy}/>I confirm this is a junk, fake or test broker record.</label>}
  {props.error&&<p className="crm-recycle__error" role="alert">{props.error}</p>}
  <div className="crm-recycle__dialog-actions"><button type="button" className="crm-recycle__restore" disabled={props.busy} onClick={props.onCancel}>Cancel</button><button type="submit" className="crm-recycle__delete" disabled={props.busy}>{props.busy?'Deleting…':'Delete permanently'}</button></div>
 </form>;
}
export default function PermanentLeadDeleteDialog(props:Props){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>{dialog?.close();}},[]);
 return <dialog ref={ref} className="crm-recycle__dialog" aria-labelledby="lead-delete-title" aria-describedby="lead-delete-description" onCancel={event=>{event.preventDefault();if(!props.busy)props.onCancel();}}><PermanentLeadDeleteForm {...props}/></dialog>;
}
