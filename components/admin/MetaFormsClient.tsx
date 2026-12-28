'use client';
import { useCallback, useEffect, useState } from 'react';
import type { FormFieldMapping, FormQuestion, FormRoute } from '../../lib/crm/meta-dynamic-form-policy';

type Record = { pageId: string; formId: string; status: string; revision: number;
  snapshot: { name: string; status: string; privacyPolicyUrl: string; otp: string; fingerprint: string; questions: FormQuestion[] };
  policy?: { mapping: FormFieldMapping; route: FormRoute } };
type Office = { id: string; name: string };
const shell = { maxWidth: 1120, margin: '2rem auto', padding: '0 1.5rem', color: '#171717' };
const card = { border: '1px solid #eaecef', borderRadius: 14, background: '#fff', padding: 20, marginTop: 18 };

const match = (questions: FormQuestion[], type: string) => questions.find(q => q.type === type)?.key || '';
function initialMapping(doc: Record): FormFieldMapping {
  if (doc.policy) return doc.policy.mapping;
  const q = doc.snapshot.questions, custom = q.filter(item => item.type === 'CUSTOM');
  const consent = custom.find(item => item.options.length === 2 && item.options.some(o => /^yes/i.test(o.key))) || custom[0];
  const other = custom.filter(item => item.key !== consent?.key);
  return { name: match(q, 'FULL_NAME') || match(q, 'FIRST_NAME'), phone: match(q, 'PHONE') || match(q, 'PHONE_OTP'),
    email: match(q, 'EMAIL') || undefined, budget: other[0]?.key, visit: other[1]?.key, purchase: other[2]?.key,
    consent: consent?.key || '', affirmative: consent?.options.find(o => /^yes/i.test(o.key))?.key || '',
    negative: consent?.options.find(o => /^no/i.test(o.key))?.key || '' };
}
async function noticeHash(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

function ReviewCard({ doc, offices, refresh }: { doc: Record; offices: Office[]; refresh: () => Promise<void> }) {
  const [mapping, setMapping] = useState<FormFieldMapping>(() => initialMapping(doc));
  const [office, setOffice] = useState(doc.policy?.route.mode === 'office' ? doc.policy.route.officeId : offices[0]?.id || '');
  const [balanced, setBalanced] = useState(doc.policy?.route.mode === 'balanced-offices');
  const [balancedOffices, setBalancedOffices] = useState<string[]>(doc.policy?.route.mode === 'balanced-offices' ? doc.policy.route.officeIds : []);
  const [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const q = doc.snapshot.questions, consent = q.find(item => item.key === mapping.consent);
  const options = (key: string) => <select value={mapping[key as keyof FormFieldMapping] || ''}
    onChange={event => setMapping(current => ({ ...current, [key]: event.target.value || undefined }))}>
    <option value="">—</option>{q.map(item => <option key={item.key} value={item.key}>{item.label} ({item.key})</option>)}
  </select>;
  async function action(kind: 'approve' | 'disable') {
    setBusy(true); setMessage('');
    try {
      const route: FormRoute = balanced ? { mode: 'balanced-offices', officeIds: balancedOffices } : { mode: 'office', officeId: office };
      const hash = consent ? await noticeHash(consent.label) : '';
      const body = kind === 'approve' ? { action: kind, pageId: doc.pageId,
        review: { pageId: doc.pageId, formId: doc.formId, revision: doc.revision, noticeSha256: hash,
          disclosureVersion: `meta:${doc.formId}:${doc.revision}`, mapping, route } } :
        { action: kind, pageId: doc.pageId, formId: doc.formId, revision: doc.revision };
      const response = await fetch('/api/meta/forms', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin', body: JSON.stringify(body) });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw Error(`Review action rejected (${result.error || response.status}). Refresh and verify the form metadata and route.`);
      }
      await refresh(); setMessage(kind === 'approve' ? 'Approved' : 'Disabled');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Review unavailable'); }
    finally { setBusy(false); }
  }
  return <article style={card}>
    <h2 style={{ margin: 0 }}>{doc.snapshot.name}</h2>
    <p>Form {doc.formId} · Page {doc.pageId} · <strong>{doc.status}</strong> · Meta {doc.snapshot.status}</p>
    <p>Privacy Policy: {doc.snapshot.privacyPolicyUrl.startsWith('https://') ?
      <a href={doc.snapshot.privacyPolicyUrl} target="_blank" rel="noopener noreferrer">{doc.snapshot.privacyPolicyUrl}</a> :
      <span>{doc.snapshot.privacyPolicyUrl}</span>} · OTP: <strong>{doc.snapshot.otp}</strong></p>
    <p>Policy fingerprint: <code>{doc.snapshot.fingerprint}</code></p>
    <details><summary>Review questions and allowed answers</summary><ul>{q.map(item =>
      <li key={item.key}><strong>{item.label}</strong> ({item.type}, {item.key})
        {item.options.length ? <ul>{item.options.map(o => <li key={o.key}>{o.value} ({o.key})</li>)}</ul> : null}</li>)}</ul></details>
    {doc.status === 'approved' || doc.status === 'auto-approved' ?
      <button type="button" disabled={busy} onClick={() => void action('disable')}>Disable form</button> : <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(230px,1fr))', gap: 12, marginTop: 16 }}>
          {(['name', 'phone', 'email', 'budget', 'visit', 'purchase', 'consent'] as const).map(key =>
            <label key={key} style={{ display: 'grid', gap: 4 }}>{key}{options(key)}</label>)}
          <label>Yes option<select value={mapping.affirmative} onChange={e => setMapping({ ...mapping, affirmative: e.target.value })}>
            <option value="">—</option>{consent?.options.map(o => <option key={o.key} value={o.key}>{o.value} ({o.key})</option>)}</select></label>
          <label>No option<select value={mapping.negative} onChange={e => setMapping({ ...mapping, negative: e.target.value })}>
            <option value="">—</option>{consent?.options.map(o => <option key={o.key} value={o.key}>{o.value} ({o.key})</option>)}</select></label>
          <label>Office<select value={office} onChange={e => setOffice(e.target.value)}>
            {offices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        </div>
        <label style={{ display: 'block', marginTop: 12 }}><input type="checkbox" checked={balanced} onChange={e => setBalanced(e.target.checked)} /> Balance across selected offices</label>
        {balanced && <fieldset><legend>Select at least two offices for routing</legend>{offices.map(item =>
          <label key={item.id} style={{ display: 'block' }}><input type="checkbox" checked={balancedOffices.includes(item.id)}
            onChange={e => setBalancedOffices(current => e.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} /> {item.name}</label>)}</fieldset>}
        <label style={{ display: 'block', marginTop: 12 }}><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> I reviewed this exact notice, Privacy Policy, required OTP, answer options and office route.</label>
        <button type="button" disabled={busy || !confirmed || doc.snapshot.status !== 'ACTIVE' || doc.snapshot.otp !== 'OTP_REQUIRED'}
          onClick={() => void action('approve')}>Approve reviewed policy</button>
      </>}
    {message && <p role="status">{message}</p>}
  </article>;
}

export default function MetaFormsClient({ offices }: { offices: Office[] }) {
  const [forms, setForms] = useState<Record[]>([]), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    const response = await fetch('/api/meta/forms', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw Error('Form registry unavailable');
    const result = await response.json() as { forms?: Record[] };
    setForms(Array.isArray(result.forms) ? result.forms : []); setLoading(false);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/meta/forms', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => { if (!response.ok) throw Error('Form registry unavailable');
        return response.json() as Promise<{ forms?: Record[] }>; })
      .then(result => { if (!controller.signal.aborted) { setForms(Array.isArray(result.forms) ? result.forms : []); setLoading(false); } })
      .catch(() => { if (!controller.signal.aborted) { setMessage('Form registry unavailable'); setLoading(false); } });
    return () => controller.abort();
  }, []);
  async function sync() {
    setBusy(true); setMessage('');
    try { const response = await fetch('/api/meta/forms', { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'discover' }) });
      if (!response.ok) throw Error('Sync unavailable'); await refresh(); setMessage('Form metadata refreshed'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Sync unavailable'); }
    finally { setBusy(false); }
  }
  return <main style={shell}><p style={{ color: '#b94c00', letterSpacing: 2 }}>OMANA PROJECTS · SUPER ADMIN</p>
    <h1>Meta Forms Review</h1><p>Only approved policies can create CRM leads. New or changed forms require review.</p>
    <button type="button" disabled={busy} onClick={() => void sync()}>Sync authorized Page forms</button>
    {message && <p role="status">{message}</p>}{loading ? <p>Loading forms…</p> : forms.length === 0 ? <p>No forms discovered.</p> :
      forms.map(doc => <ReviewCard key={`${doc.pageId}:${doc.formId}:${doc.revision}`} doc={doc} offices={offices} refresh={refresh} />)}
  </main>;
}
