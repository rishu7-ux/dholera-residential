"use client";

import { useEffect, useRef, useState } from "react";
import { LuHistory, LuX } from "react-icons/lu";

type Change = { field: string; from: string | null; to: string | null };
type Activity = { id: string; leadId: string; event: string; changes: Change[]; actor: string; role: string; at: string; leadName?: string; project?: string; contactRequest?: {kind:string;channels:string[]} };
type Lead = { name: string; phone: string; email: string; project: string; status: string; assignedSalesperson: string; createdAt: string; lastUpdatedAt: string | null; updateCount: number };
type HistoryPage = { lead: Lead; activities: Activity[]; hasMore: boolean; page: number };
type RecentPage = { summary: { uniqueLeads: number; updates: number; statusChanges: number; notesUpdates: number }; teams?: { id: string; name: string }[]; staff?: { id: string; name: string }[]; activities: Activity[]; total: number; hasMore: boolean; page: number };

const labels: Record<string, string> = { creation: "Creation", status: "Lifecycle status", priority: "Status", notes: "Notes", nextFollowUpAt: "Follow-up", assignedSalesperson: "Assigned salesperson", name: "Customer name", phone: "Mobile number", email: "Email", project: "Project", lastContactedAt: "Last contacted", message: "Requirements", budget: "Budget", source: "Source", eventName: "Event", eventLocation: "Event location", consent: "Contact consent", office: "Office", team: "Team" };
const priorityNames: Record<string, string> = { hot: "Hot", warm: "Warm", cold: "Cold", junk: "Junk", "eoi-done": "EOI Done", "booking-done": "Booking Done", unclassified: "Select Status" };
export function ist(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true,
  }).format(date) + " IST";
}
const text = (value: string | null) => value == null || value === "" ? "—" : value;
const changeText = (change: Change, value: string | null) => ["nextFollowUpAt", "lastContactedAt"].includes(change.field) ? ist(value) :
  change.field === "priority" && value ? priorityNames[value] || value : text(value);
const preview = (value: string) => value.length > 110 ? `${value.slice(0, 110)}…` : value;

type ContactChannel = 'phone' | 'email' | 'whatsapp';
function ContactRestrictions({leadId, onRecorded}:{leadId:string;onRecorded:()=>void}) {
  const [channels,setChannels]=useState<Record<ContactChannel,string>|null>(null);
  const [selected,setSelected]=useState<ContactChannel[]>([]);
  const [kind,setKind]=useState<'objection'|'withdrawal'>('objection');
  const [error,setError]=useState(''); const [message,setMessage]=useState(''); const [saving,setSaving]=useState(false);
  useEffect(()=>{const c=new AbortController();void fetch(`/api/crm/contact-suppression?leadId=${encodeURIComponent(leadId)}`,{credentials:'same-origin',cache:'no-store',signal:c.signal})
    .then(async r=>{if(!r.ok)throw Error('Contact restrictions could not be loaded.');return r.json() as Promise<{channels:Record<ContactChannel,string>}>;})
    .then(r=>setChannels(r.channels)).catch(()=>{if(!c.signal.aborted)setError('Contact restrictions could not be loaded.');});return()=>c.abort();},[leadId]);
  async function save(){if(saving||!selected.length||!window.confirm('Record this customer request and stop the selected contact channels?'))return;setSaving(true);setError('');setMessage('');
    try{const r=await fetch('/api/crm/contact-suppression',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({leadId,kind,channels:selected})});
      if(!r.ok)throw Error('The request could not be recorded. Refresh and try again.');setChannels(current=>current?{...current,...Object.fromEntries(selected.map(c=>[c,'suppressed']))}:current);setSelected([]);setMessage('Customer request recorded. Generic follow-up was cleared.');onRecorded();
    }catch(e){setError(e instanceof Error?e.message:'The request could not be recorded.');}finally{setSaving(false);}}
  return <section aria-label="Contact restrictions" className="crm-history-lead"><h3>Contact restrictions</h3>
    <p>Unknown means permission has not been established. Check the applicable contact rules before contacting the customer.</p>
    {channels && <><ul>{(['phone','email','whatsapp'] as const).map(c=><li key={c}>{c === 'whatsapp' ? 'WhatsApp' : c[0].toUpperCase()+c.slice(1)}: {channels[c] === 'suppressed' ? 'Do not contact' : 'Not established'}</li>)}</ul>
      <label>Customer request <select value={kind} onChange={e=>setKind(e.target.value as 'objection'|'withdrawal')} disabled={saving}><option value="objection">Objection</option><option value="withdrawal">Withdrawal</option></select></label>
      <fieldset disabled={saving}><legend>Channels to stop</legend>{(['phone','email','whatsapp'] as const).map(c=><label key={c}><input type="checkbox" checked={selected.includes(c)} disabled={channels[c]==='suppressed'} onChange={e=>setSelected(current=>e.target.checked?[...current,c]:current.filter(x=>x!==c))} /> {c==='whatsapp'?'WhatsApp':c[0].toUpperCase()+c.slice(1)} </label>)}</fieldset>
      <button type="button" disabled={saving||!selected.length} onClick={()=>void save()}>{saving?'Recording…':'Record customer request'}</button></>}
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
  </section>;
}

export function LeadHistoryDrawer({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const [data, setData] = useState<HistoryPage | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/crm/activity-history?mode=history&lead=${encodeURIComponent(leadId)}&page=${page}`, {
      credentials: "same-origin", cache: "no-store", signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error("Lead history could not load.");
      return response.json() as Promise<HistoryPage>;
    }).then((result) => {
      setData(result);
      setActivities((previous) => page === 1 ? result.activities : [...previous, ...result.activities]);
      setLoading(false);
    }).catch(() => { if (!controller.signal.aborted) { setError("Lead history could not load."); setLoading(false); } });
    return () => controller.abort();
  }, [leadId, page, retry]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [leadId, onClose]);
  return <div className="crm-history-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <aside className="crm-history-drawer" role="dialog" aria-modal="true" aria-label="Lead Activity History">
      <header className="crm-history-drawer__header"><div><span className="crm-section-title__eyebrow">LEAD ACTIVITY</span><h2>Lead Activity History</h2></div>
        <button type="button" className="crm-history-close" onClick={onClose} aria-label="Close history"><LuX /></button></header>
      {error && <p role="alert">{error}</p>}
      {data && <><div className="crm-history-lead">
        <h3>{data.lead.name}</h3><p>{data.lead.phone || "—"}{data.lead.email ? ` · ${data.lead.email}` : ""}</p>
        <dl><div><dt>Project</dt><dd>{data.lead.project || "—"}</dd></div><div><dt>Current Status</dt><dd><span className={`crm-history-status crm-history-status--${data.lead.status}`}>{priorityNames[data.lead.status] || data.lead.status}</span></dd></div>
          <div><dt>Assigned to</dt><dd>{data.lead.assignedSalesperson}</dd></div><div><dt>Created</dt><dd>{ist(data.lead.createdAt)}</dd></div>
          <div><dt>Last updated</dt><dd>{ist(data.lead.lastUpdatedAt)}</dd></div><div><dt>Recorded updates</dt><dd>{data.lead.updateCount}</dd></div></dl></div>
        <ContactRestrictions leadId={leadId} onRecorded={()=>{setPage(1);setRetry(x=>x+1);}} />
        <h3 className="crm-history-timeline-title">Activity Timeline</h3>
        <ol className="crm-history-timeline">{activities.map((activity) => <li key={activity.id}>
          <span className="crm-history-timeline__icon"><LuHistory /></span><div className="crm-history-timeline__content">
            <strong>{activity.event.replaceAll("-", " ")}</strong><time dateTime={activity.at}>{ist(activity.at)}</time>
            <p>{activity.actor} · {activity.role.replaceAll("-", " ")}</p>
            {activity.contactRequest && <p>{activity.contactRequest.kind}: {activity.contactRequest.channels.join(', ')}</p>}
            {activity.changes.map((change, index) => <div className="crm-history-change" key={`${change.field}-${index}`}>
              <b>{labels[change.field] || change.field}</b><span>{changeText(change, change.from)} → {changeText(change, change.to)}</span>
            </div>)}
          </div></li>)}</ol>
        {!activities.length && !loading && <p>No recorded activity for this lead.</p>}
        {data.hasMore && <button type="button" className="crm-history-more" disabled={loading} onClick={() => {
          setLoading(true);
          if (error) { setError(""); setRetry((current) => current + 1); }
          else setPage((current) => current + 1);
        }}>{error ? "Retry older activity" : "Load older activity"}</button>}</>}
      {loading && <p className="crm-history-loading">Loading activity…</p>}
    </aside>
  </div>;
}

export function RecentLeadUpdates({ officeCode, role, personId, onViewHistory }: {
  officeCode: string; role: "super-admin" | "team-leader" | "salesperson"; personId?: string; onViewHistory: (leadId: string) => void;
}) {
  const [selectedOffice, setSelectedOffice] = useState(officeCode);
  const [officeOptions,setOfficeOptions]=useState<{code:string;name:string}[]>([]);
  useEffect(()=>{
    if(role!=="super-admin" || officeCode === "individual")return;
    const controller=new AbortController();
    void (async()=>{
      const rows:{code:string;name:string}[]=[];
      for(let page=1;;page++){
        const response=await fetch(`/api/crm-offices?where[active][equals]=true&limit=100&page=${page}&depth=0`,{credentials:"same-origin",cache:"no-store",signal:controller.signal});
        if(!response.ok)throw new Error("Offices unavailable");
        const result=await response.json() as {docs:{code:string;name:string}[];hasNextPage:boolean};
        rows.push(...result.docs.map(office=>({code:office.code,name:office.name})));
        if(!result.hasNextPage)break;
      }
      if(!controller.signal.aborted)setOfficeOptions(rows);
    })().catch(()=>{});
    return ()=>controller.abort();
  },[role, officeCode]);
  const optionsCache = useRef<Record<string, { staff: { id: string; name: string }[]; teams: { id: string; name: string }[] }>>({});
  const [date, setDate] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
  const [actor, setActor] = useState("");
  const [team, setTeam] = useState("");
  const [type, setType] = useState("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RecentPage | null>(null);
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([]);
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const dayLabel = date === today ? "Today" : "On Selected Day";
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ mode: "recent", office: selectedOffice, date, actor, type, team,
      page: String(page), options: optionsCache.current[selectedOffice] ? "0" : "1" });
    if (officeCode === "individual" && personId) params.set("person", personId);
    void fetch(`/api/crm/activity-history?${params}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error("Recent lead updates could not load."); return response.json() as Promise<RecentPage>; })
      .then((result) => {
        setData(result);
        if (result.staff && result.teams) {
          optionsCache.current[selectedOffice] = { staff: result.staff, teams: result.teams };
          setStaff(result.staff); setTeams(result.teams);
        }
        setError("");
      })
      .catch(() => { if (!controller.signal.aborted) setError("Recent lead updates could not load."); });
    return () => controller.abort();
  }, [selectedOffice, date, actor, type, team, page, officeCode, personId]);
  return <section className="crm-activity-section" aria-labelledby="crm-activity-heading">
    <div className="crm-section-title"><div><span className="crm-section-title__eyebrow">TEAM ACTIVITY</span><h2 id="crm-activity-heading">Recent Lead Updates</h2></div><span>Actual recorded updates · {date}</span></div>
    <div className="crm-recent-metrics">{[
      [`Unique Leads Updated ${dayLabel}`, data?.summary.uniqueLeads], [`Total Updates ${dayLabel}`, data?.summary.updates],
      [`Status Changes ${dayLabel}`, data?.summary.statusChanges], [`Notes Updates ${dayLabel}`, data?.summary.notesUpdates],
    ].map(([label, value]) => <div className="crm-recent-metric" key={String(label)}><span>{label}</span><strong>{value ?? "—"}</strong></div>)}</div>
    <div className="crm-recent-filters"><label>Date <input type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1); setData(null); }} /></label>
      {role === "super-admin" && officeCode !== "individual" && <label>Office <select value={selectedOffice} onChange={(event) => { const next = event.target.value as typeof officeCode;
        setSelectedOffice(next); setTeam(""); setActor(""); setPage(1); setData(null);
        setStaff(optionsCache.current[next]?.staff || []); setTeams(optionsCache.current[next]?.teams || []);
      }}>{officeOptions.map(office=><option key={office.code} value={office.code}>{office.name}</option>)}</select></label>}
      <label>Salesperson <select value={actor} onChange={(event) => { setActor(event.target.value); setPage(1); setData(null); }}><option value="">All salespeople</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
      <label>Activity <select value={type} onChange={(event) => { setType(event.target.value); setPage(1); setData(null); }}><option value="all">All activity</option><option value="status">Status</option><option value="notes">Notes</option><option value="follow-up">Follow-up</option><option value="assignment">Assignment</option><option value="customer">Customer details</option></select></label>
      {role === "super-admin" && officeCode !== "individual" && <label>Team <select value={team} onChange={(event) => { setTeam(event.target.value); setPage(1); setData(null); }}><option value="">All teams</option>{teams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      {role !== "super-admin" && <span className="crm-recent-office">{officeCode === "individual" ? "Personal CRM" : `${officeCode} office`}</span>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="crm-table-card"><div className="crm-table-scroll"><table className="crm-table"><thead><tr><th>Salesperson</th><th>Customer</th><th>Project</th><th>Activity type</th><th>Previous value</th><th>Updated value</th><th>Updated at</th><th>History</th></tr></thead>
      <tbody>{data?.activities.map((activity) => <tr key={activity.id}><td>{activity.actor}</td><td>{activity.leadName}</td><td>{activity.project || "—"}</td>
        <td>{activity.changes.map((change) => labels[change.field] || change.field).join(", ") || activity.event.replaceAll("-", " ")}</td>
        <td>{preview(activity.changes.map((change) => changeText(change, change.from)).join(" · ") || "—")}</td>
        <td>{preview(activity.changes.map((change) => changeText(change, change.to)).join(" · ") || "—")}</td>
        <td>{ist(activity.at)}</td><td><button type="button" className="crm-history-link" onClick={() => onViewHistory(activity.leadId)}>View History</button></td></tr>)}</tbody></table>
      {!data?.activities.length && !error && <div className="crm-empty">{data ? "No recorded updates match these filters." : "Loading recent updates…"}</div>}</div>
      <div className="crm-table-card__footer"><span>Page {page}{data ? ` · ${data.total ?? data.activities.length} updates` : ""}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button><button type="button" disabled={!data?.hasMore} onClick={() => setPage((current) => current + 1)}>Next</button></div></div>
    </div>
  </section>;
}
