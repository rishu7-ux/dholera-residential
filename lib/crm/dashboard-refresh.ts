type RefreshWindow = Pick<Window, 'addEventListener' | 'removeEventListener' | 'setInterval' | 'clearInterval'>;
type RefreshDocument = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

export class CrmReportRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function readCrmDashboardReport<T>(url: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<T> {
  const response = await fetcher(url, {credentials: 'same-origin', cache: 'no-store', signal});
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as {error?: string};
    throw new CrmReportRequestError(result.error || `Report request failed (${response.status})`, response.status);
  }
  return response.json() as Promise<T>;
}

type HistoryPage<Activity, Lead> = {lead: Lead; activities: Activity[]; hasMore: boolean; page: number};

/** Rebuild loaded history pages, so a refresh neither appends duplicates nor loses new events. */
export async function readCrmLeadHistory<Activity extends {id: string}, Lead>(
  leadId: string, page: number, signal: AbortSignal, fetcher: typeof fetch = fetch,
): Promise<HistoryPage<Activity, Lead>> {
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid history page');
  const pages = await Promise.all(Array.from({length: page}, (_, index) => readCrmDashboardReport<HistoryPage<Activity, Lead>>(
    `/api/crm/activity-history?mode=history&lead=${encodeURIComponent(leadId)}&page=${index + 1}`, signal, fetcher,
  )));
  const activities = [...new Map(pages.flatMap(result => result.activities).map(activity => [activity.id, activity])).values()];
  return {...pages[pages.length - 1], lead: pages[0].lead, activities};
}

/** Refresh existing authenticated reads only. This never creates or updates leads. */
export function subscribeCrmDashboardRefresh(
  browser: RefreshWindow,
  document: RefreshDocument,
  refresh: () => void,
  canRefresh: () => boolean,
): () => void {
  const requestRefresh = () => {
    if (document.visibilityState === 'visible' && canRefresh()) refresh();
  };
  const timer = browser.setInterval(requestRefresh, 30_000);
  browser.addEventListener('focus', requestRefresh);
  browser.addEventListener('online', requestRefresh);
  document.addEventListener('visibilitychange', requestRefresh);
  return () => {
    browser.clearInterval(timer);
    browser.removeEventListener('focus', requestRefresh);
    browser.removeEventListener('online', requestRefresh);
    document.removeEventListener('visibilitychange', requestRefresh);
  };
}
