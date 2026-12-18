'use client';
import {LuHandshake,LuInbox,LuUsers} from 'react-icons/lu';
type Tab='brokers'|'leads';
export function RecycleBinTabs({tab,onChange,disabled=false}:{tab:Tab;onChange:(tab:Tab)=>void;disabled?:boolean}){
 const options=[{id:'brokers' as const,label:'Brokers',Icon:LuHandshake},{id:'leads' as const,label:'Leads',Icon:LuUsers}];
 return <div className="crm-recycle__tabs" role="tablist" aria-label="Recycle Bin sections">{options.map(({id,label,Icon})=><button key={id} type="button" role="tab" id={`recycle-tab-${id}`} aria-controls="recycle-panel" aria-selected={tab===id} tabIndex={tab===id?0:-1} disabled={disabled} className={`crm-recycle__tab${tab===id?' crm-recycle__tab--active':''}`} onClick={()=>onChange(id)} onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?'brokers':event.key==='End'?'leads':id==='brokers'?'leads':'brokers';onChange(next);document.getElementById(`recycle-tab-${next}`)?.focus();}}><Icon aria-hidden="true"/>{label}</button>)}</div>;
}
export function RecycleBinEmpty(){return <div className="crm-recycle__empty"><span className="crm-recycle__empty-icon"><LuInbox aria-hidden="true"/></span><h4>No deleted records found.</h4><p>Deleted records will appear here when available.</p></div>;}
