"use client";

import { useEffect, useRef, useState } from "react";
import { LuPlus, LuX } from "react-icons/lu";

type BrokerOption={_id:string;name:string;brokerId:string;agencyName:string;invitedByName:string};
type Office = { officeId: string; officeName: string; teamId: string; salespeople: Array<{ id: string; name: string }> };
type Props = { brokerEnabled?: boolean; onClose: () => void; role: "super-admin" | "team-leader" | "salesperson"; currentOfficeId: string };

const sources = ["Event/Exhibition", "Site Visit", "Walk-in", "Personal Meeting", "Cold Calling", "Other"];
const projects = [
  ["omana-projects", "Omana Projects"], ["dholera-residential", "Dholera Residential"],
  ["dholera-estate-1", "Dholera Estate 1"], ["dholera-estate-2", "Dholera Estate 2"],
  ["dholeraestates", "Dholera Estates"], ["dholeraindustrial", "Dholera Industrial"],
];

export default function ManualLeadForm({ brokerEnabled = false, onClose, role, currentOfficeId }: Props) {
  const [offices, setOffices] = useState<Office[]>([]);
  const [source, setSource] = useState("");
  const [brokers,setBrokers] = useState<BrokerOption[]>([]);
  const [brokerQuery,setBrokerQuery]=useState("");
  const [brokerId,setBrokerId]=useState("");
  const [brokerError,setBrokerError]=useState("");
  const [officeId, setOfficeId] = useState(currentOfficeId);
  const [salespersonId, setSalespersonId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/crm/manual-leads", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Staff and office options could not load.");
        return response.json() as Promise<{ offices: Office[] }>;
      })
      .then((result) => {
        const options = result.offices;
        setOffices(options);
        const selected = options.find((item) => item.officeId === currentOfficeId) || options[0];
        if (selected) {
          setOfficeId(selected.officeId);
          if (role === "salesperson") setSalespersonId(selected.salespeople[0]?.id || "");
        }
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Form unavailable.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [currentOfficeId, role]);

  useEffect(() => {
    if (!brokerEnabled || source !== "Broker") return;
    const controller = new AbortController();
    void fetch(`/api/crm/brokers?mode=registered-options&office=${encodeURIComponent(officeId)}&q=${encodeURIComponent(brokerQuery)}`, { signal: controller.signal, cache: "no-store" }).then(async r => { if(!r.ok) throw Error("Registered brokers could not load"); return r.json(); }).then(d => { setBrokers(d.docs); setBrokerError(""); }).catch((error) => { if (!controller.signal.aborted) { setBrokers([]); setBrokerError(error.message); } });
    return () => controller.abort();
  }, [brokerEnabled, source, officeId, brokerQuery]);
  const office = offices.find((item) => item.officeId === officeId);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !office || !salespersonId) return;
    submitting.current = true;
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const followUp = String(form.get("nextFollowUpAt") || "");
    let followUpIso = "";
    if (followUp) {
      const parsedFollowUp = new Date(followUp);
      if (!Number.isFinite(parsedFollowUp.getTime())) {
        setError("Enter a valid follow-up date.");
        submitting.current = false;
        setSaving(false);
        return;
      }
      followUpIso = parsedFollowUp.toISOString();
    }
    const body = {
      officeId, salespersonId,
      ...(source === "Broker" ? { brokerId: String(form.get("brokerId") || "") } : {}),
      name: String(form.get("name") || ""), phone: String(form.get("phone") || ""),
      email: String(form.get("email") || ""), source: String(form.get("source") || ""),
      priority: String(form.get("priority") || "unclassified"),
      eventName: String(form.get("eventName") || ""), eventLocation: String(form.get("eventLocation") || ""),
      project: String(form.get("project") || ""), budget: String(form.get("budget") || ""),
      nextFollowUpAt: followUpIso,
      requirements: String(form.get("requirements") || ""), notes: String(form.get("notes") || ""),
      consent: form.get("consent") === "on",
    };
    try {
      const response = await fetch("/api/crm/manual-leads", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json() as { id?: string; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error || "Lead could not be saved.");
      window.location.assign(`/admin/collections/central-leads/${encodeURIComponent(result.id)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Lead could not be saved.");
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="crm-manual-overlay" role="presentation">
      <section className="crm-manual-dialog" role="dialog" aria-modal="true" aria-labelledby="crm-manual-title">
        <header className="crm-manual-header">
          <div><span>OMANA PROJECTS • SALES CRM</span><h2 id="crm-manual-title">Add a lead</h2></div>
          <button type="button" onClick={onClose} aria-label="Close Add Lead form" disabled={saving}><LuX /></button>
        </header>
        {loading ? <p className="crm-manual-message">Loading your authorized office and team…</p> : (
          <form className="crm-manual-form" onSubmit={save}>
            {error && <p className="crm-manual-error" role="alert">{error}</p>}
            {!offices.length && <p className="crm-manual-error" role="alert">No eligible office and salesperson are available for your account.</p>}
            <div className="crm-manual-grid">
              <label>Customer name <b>*</b><input name="name" required maxLength={120} autoComplete="name" /></label>
              <label>Mobile number <b>*</b><input name="phone" type="tel" required inputMode="tel" maxLength={30} autoComplete="tel" /></label>
              <label>Email address<input name="email" type="email" maxLength={254} autoComplete="email" /></label>
              {source === "Broker" && <label>Registered broker <b>*</b><input aria-label="Search registered brokers" placeholder="Search broker name, ID or agency" value={brokerQuery} onChange={e=>{setBrokerQuery(e.target.value);setBrokerId("")}}/><select name="brokerId" required value={brokerId} onChange={e=>setBrokerId(e.target.value)}><option value="" disabled>Select registered broker</option>{brokers.map(b=><option key={b._id} value={b._id}>{b.name} · {b.brokerId} · {b.agencyName} · Invited by {b.invitedByName}</option>)}</select>{brokerError&&<small role="alert">{brokerError}</small>}</label>}
              <label>Lead source <b>*</b><select name="source" required value={source} onChange={e=>{setSource(e.target.value);setBrokerId("");setBrokerQuery("")}}><option value="" disabled>Select source</option>{(brokerEnabled ? [...sources,"Broker"] : sources).map((source) => <option key={source}>{source}</option>)}</select></label>
              <label>Lead Priority<select name="priority" defaultValue="unclassified"><option value="unclassified" disabled>Select Status</option><option value="hot">Hot</option><option value="warm">Warm</option><option value="cold">Cold</option><option value="junk">Junk</option><option value="eoi-done">EOI Done</option><option value="booking-done">Booking Done</option></select></label>
              <label>Event name<input name="eventName" maxLength={160} /></label>
              <label>Event location<input name="eventLocation" maxLength={160} /></label>
              <label>Interested project <b>*</b><select name="project" required defaultValue=""><option value="" disabled>Select project</option>{projects.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
              <label>Customer budget<input name="budget" maxLength={100} /></label>
              <label>Next follow-up<input name="nextFollowUpAt" type="datetime-local" /></label>
              {role === "super-admin" && <label>Office <b>*</b><select value={officeId} onChange={(event) => { setOfficeId(event.target.value); setSalespersonId(""); setBrokerId(""); setBrokerQuery(""); }} required>{offices.map((item) => <option value={item.officeId} key={item.officeId}>{item.officeName}</option>)}</select></label>}
              {role !== "super-admin" && <div className="crm-manual-scope">Office: <strong>{office?.officeName || "Unavailable"}</strong></div>}
              {role !== "salesperson" ? <label>Assign salesperson <b>*</b><select value={salespersonId} onChange={(event) => setSalespersonId(event.target.value)} required><option value="">Select eligible salesperson</option>{office?.salespeople.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}</select></label>
                : <div className="crm-manual-scope">Assigned to: <strong>{office?.salespeople[0]?.name || "Unavailable"}</strong></div>}
              <label className="crm-manual-wide">Customer requirements<textarea name="requirements" rows={3} maxLength={2000} /></label>
              <label className="crm-manual-wide">Notes<textarea name="notes" rows={3} maxLength={2000} /></label>
              <label className="crm-manual-consent"><input name="consent" type="checkbox" required /> Customer agreed to be contacted about this enquiry. <b>*</b></label>
            </div>
            <footer className="crm-manual-actions"><button type="button" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" disabled={saving || !office || !salespersonId}><LuPlus aria-hidden="true" /> {saving ? "Saving…" : "Save Lead"}</button></footer>
          </form>
        )}
      </section>
    </div>
  );
}
