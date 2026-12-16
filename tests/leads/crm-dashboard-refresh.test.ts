import assert from 'node:assert/strict';
import test from 'node:test';
import {CrmReportRequestError, readCrmDashboardReport, readCrmLeadHistory, subscribeCrmDashboardRefresh} from '../../lib/crm/dashboard-refresh';
import {buildCrmReport, type ReportLead} from '../../lib/crm/report-core';

function environment() {
  let next = 0;
  const timers = new Map<number, () => void>();
  const browser = Object.assign(new EventTarget(), {
    setInterval(handler: TimerHandler, delay?: number) {
      assert.equal(delay, 30_000);
      assert.equal(typeof handler, 'function');
      timers.set(++next, handler as () => void);
      return next;
    },
    clearInterval(id?: number) { if (id !== undefined) timers.delete(id); },
  });
  const document = Object.assign(new EventTarget(), {visibilityState: 'visible' as DocumentVisibilityState});
  return {browser, document, tick: () => [...timers.values()].forEach(callback => callback()), timers};
}

test('an open admin report receives a salesperson status and note edit on the next refresh', () => {
  for (const office of ['noida', 'ahmedabad', 'gladiator']) {
    const env = environment();
    const lead: ReportLead = {id: `${office}-synthetic`, name: 'Synthetic lead', priority: 'warm',
      notes: 'Initial note', createdAt: '2026-12-16T01:00:00Z', updatedAt: '2026-12-16T01:00:00Z'};
    const report = () => buildCrmReport([lead], new Map(), {period:'all',kind:'overview',format:'json'},
      {start:null,endExclusive:null,label:'All dates'});
    let visible = report();
    const unsubscribe = subscribeCrmDashboardRefresh(env.browser, env.document, () => {visible = report();}, () => true);
    lead.priority = 'junk'; lead.notes = 'Customer has no requirement'; lead.updatedAt = '2026-12-16T02:00:00Z';
    assert.equal(visible.table.rows[0][13], 'warm'); // Reproduces the stale open dashboard.
    env.tick();
    assert.equal(visible.table.rows[0][13], 'junk');
    assert.equal(visible.table.rows[0][11], lead.notes);
    assert.equal(visible.table.rows[0][12], lead.updatedAt.replace('Z','.000Z'));
    assert.equal(visible.summary.priorities.find(row => row.label === 'junk')?.count, 1);
    assert.equal(visible.table.rows[0][0], `${office}-synthetic`);
    unsubscribe();
  }
});

test('returning to the CRM tab or reconnecting refreshes without a full reload', () => {
  const env = environment(); let calls = 0;
  const unsubscribe = subscribeCrmDashboardRefresh(env.browser, env.document, () => {calls++;}, () => true);
  assert.equal(calls, 0); // Initial data loading stays with the existing scoped request.
  env.browser.dispatchEvent(new Event('focus'));
  env.browser.dispatchEvent(new Event('online'));
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls, 3);
  unsubscribe();
});

test('hidden CRM tabs do not issue background refreshes', () => {
  const env = environment(); let calls = 0;
  const unsubscribe = subscribeCrmDashboardRefresh(env.browser, env.document, () => {calls++;}, () => true);
  env.document.visibilityState = 'hidden';
  env.tick(); env.browser.dispatchEvent(new Event('focus')); env.browser.dispatchEvent(new Event('online'));
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls, 0);
  env.document.visibilityState = 'visible'; env.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls, 1);
  unsubscribe();
});

test('pending reads and protected editing/session states pause refreshes until safe', () => {
  const env = environment(); let calls = 0, allowed = false;
  const unsubscribe = subscribeCrmDashboardRefresh(env.browser, env.document, () => {calls++; allowed = false;}, () => allowed);
  env.tick(); env.browser.dispatchEvent(new Event('focus'));
  assert.equal(calls, 0);
  allowed = true; env.tick(); env.tick(); env.browser.dispatchEvent(new Event('focus'));
  assert.equal(calls, 1); // No overlapping read while the caller is busy.
  allowed = true; env.tick(); assert.equal(calls, 2);
  unsubscribe();
});

test('unmounting removes the timer and all refresh listeners', () => {
  const env = environment(); let calls = 0;
  const unsubscribe = subscribeCrmDashboardRefresh(env.browser, env.document, () => {calls++;}, () => true);
  unsubscribe();
  assert.equal(env.timers.size, 0);
  env.tick(); env.browser.dispatchEvent(new Event('focus')); env.browser.dispatchEvent(new Event('online'));
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls, 0);
});

test('refresh reads use the existing office filters and session without caching or writes', async () => {
  const signal = new AbortController().signal;
  const url = '/api/crm/reports?office=gladiator&period=monthly&salesperson=aaaaaaaaaaaaaaaaaaaaaaaa';
  const fetcher: typeof fetch = async (input, init) => {
    assert.equal(input, url);
    assert.equal(init?.credentials, 'same-origin');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.signal, signal);
    assert.equal(init?.method, undefined); // Default GET; no ingestion or record mutation.
    return Response.json({status:'junk'});
  };
  assert.deepEqual(await readCrmDashboardReport(url, signal, fetcher), {status:'junk'});
});

test('authentication and permission failures remain distinguishable from transient refresh errors', async () => {
  for (const status of [401, 403, 500]) {
    const fetcher: typeof fetch = async () => Response.json({error:'Request denied'}, {status});
    await assert.rejects(readCrmDashboardReport('/api/crm/reports', new AbortController().signal, fetcher), error => {
      assert.ok(error instanceof CrmReportRequestError);
      assert.equal(error.status, status);
      assert.equal(error.message, 'Request denied');
      return true;
    });
  }
});

test('refresh cancellation is propagated so stale responses cannot replace current scope data', async () => {
  const controller = new AbortController();controller.abort();
  const fetcher: typeof fetch = async (_input, init) => {init?.signal?.throwIfAborted();return Response.json({});};
  await assert.rejects(readCrmDashboardReport('/api/crm/reports', controller.signal, fetcher), {name:'AbortError'});
});

test('an open history refresh includes new events and rebuilds loaded pages without duplicates', async () => {
  let updated = false;
  const requests: number[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input), 'https://crm.example.invalid');
    assert.equal(url.searchParams.get('lead'), 'synthetic-lead');
    assert.equal(init?.credentials, 'same-origin');assert.equal(init?.cache, 'no-store');
    const page = Number(url.searchParams.get('page'));requests.push(page);
    return Response.json({lead:{status:updated ? 'junk' : 'warm',updateCount:updated ? 3 : 2},page,hasMore:page < 3,
      activities:page === 1 ? [{id:updated ? 'new' : 'a'},{id:'b'}] : [{id:'b'},{id:'older'}]});
  };
  const signal = new AbortController().signal;
  const before = await readCrmLeadHistory<{id:string},{status:string;updateCount:number}>('synthetic-lead', 2, signal, fetcher);
  updated = true;
  const after = await readCrmLeadHistory<{id:string},{status:string;updateCount:number}>('synthetic-lead', 2, signal, fetcher);
  assert.equal(before.lead.status, 'warm');assert.equal(after.lead.status, 'junk');
  assert.equal(after.lead.updateCount, 3);
  assert.deepEqual(after.activities.map(activity => activity.id), ['new','b','older']);
  assert.equal(after.page, 2);assert.equal(after.hasMore, true);
  assert.deepEqual(requests, [1,2,1,2]);
});

test('history refresh rejects invalid pagination without fetching records', async () => {
  const fetcher: typeof fetch = async () => {throw new Error('Must not fetch');};
  for (const page of [0,-1,1.5,NaN]) {
    await assert.rejects(readCrmLeadHistory('synthetic', page, new AbortController().signal, fetcher), /Invalid history page/);
  }
});
