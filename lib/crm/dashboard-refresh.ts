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
