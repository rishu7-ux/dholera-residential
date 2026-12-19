'use client';
import React,{useEffect,useRef} from 'react';
export function deleteConfirmationValid(confirmation:string,reason:string){return confirmation==='DELETE'&&reason.trim().length>=10&&reason.length<=500;}
type Props={name:string;confirmation:string;reason:string;busy:boolean;error:string;onConfirmation:(value:string)=>void;onReason:(value:string)=>void;onCancel:()=>void;onConfirm:()=>void};
export function PermanentLeadDeleteForm(props:Props){
 return <form onSubmit={event=>{event.preventDefault();if(!props.busy&&deleteConfirmationValid(props.confirmation,props.reason))props.onConfirm();}}>
  <h3 id="lead-delete-title">Permanently delete lead?</h3>
  <p id="lead-delete-description">Delete <strong>{props.name}</strong> from the Recycle Bin. You cannot restore this lead afterward. Its linked broker and audit history will remain.</p>
  <label htmlFor="lead-delete-confirmation">Type DELETE to confirm</label>
  <input id="lead-delete-confirmation" autoComplete="off" spellCheck={false} value={props.confirmation} disabled={props.busy} onChange={event=>props.onConfirmation(event.target.value)} aria-describedby="lead-delete-help"/>
  <label htmlFor="lead-delete-reason">Reason for permanent deletion</label>
  <textarea id="lead-delete-reason" value={props.reason} maxLength={500} disabled={props.busy} onChange={event=>props.onReason(event.target.value)} aria-describedby="lead-delete-help"/>
  <p id="lead-delete-help">Enter DELETE in capital letters and a reason of 10–500 characters. The Delete button becomes available when both are complete.</p>
  {props.error&&<p className="crm-recycle__error" role="alert">{props.error}</p>}
  <div className="crm-recycle__dialog-actions"><button type="button" className="crm-recycle__restore" disabled={props.busy} onClick={props.onCancel}>Cancel</button><button type="submit" className="crm-recycle__delete" disabled={props.busy||!deleteConfirmationValid(props.confirmation,props.reason)}>{props.busy?'Deleting…':'Delete permanently'}</button></div>
 </form>;
}
export default function PermanentLeadDeleteDialog(props:Props){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>{dialog?.close();}},[]);
 return <dialog ref={ref} className="crm-recycle__dialog" aria-labelledby="lead-delete-title" aria-describedby="lead-delete-description" onCancel={event=>{event.preventDefault();if(!props.busy)props.onCancel();}}><PermanentLeadDeleteForm {...props}/></dialog>;
}
