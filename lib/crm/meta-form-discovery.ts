import { createHmac } from 'node:crypto';
import { normalizeFormMetadata, type FormSnapshot } from './meta-dynamic-form-policy';

type Environment = Record<string, string | undefined>;
const fields = 'id,page_id,name,status,questions,privacy_policy_url,phone_otp_verification_type';
const validId = (value: string) => /^\d{1,40}$/.test(value);

function graphContext(pageId: string, authorizedPages: ReadonlySet<string>, env: Environment) {
  if (!validId(pageId) || !authorizedPages.has(pageId) ||
      !/^v\d+\.\d+$/.test(env.META_GRAPH_API_VERSION || '') ||
      !env.META_APP_SECRET || !env.META_PAGE_ACCESS_TOKEN) throw Error('Meta Page discovery is not authorized');
  const token = env.META_PAGE_ACCESS_TOKEN;
  const proof = createHmac('sha256', env.META_APP_SECRET).update(token).digest('hex');
  return { version: env.META_GRAPH_API_VERSION, token, proof };
}

async function graphGet(url: URL, token: string, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error('Meta form metadata unavailable');
  const body = await response.json();
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('Invalid Meta form metadata');
  return body as Record<string, unknown>;
}

/** Metadata only. This function never calls a form's leads edge. */
export async function discoverPageForms(pageId: string, authorizedPages: ReadonlySet<string>, env: Environment, fetcher: typeof fetch = fetch): Promise<FormSnapshot[]> {
  const { version, token, proof } = graphContext(pageId, authorizedPages, env);
  const forms: FormSnapshot[] = [], seen = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const url = new URL(`https://graph.facebook.com/${version}/${pageId}/leadgen_forms`);
    url.searchParams.set('fields', fields);
    url.searchParams.set('limit', '100');
    url.searchParams.set('appsecret_proof', proof);
    if (cursor) url.searchParams.set('after', cursor);
    const result = await graphGet(url, token, fetcher);
    if (!Array.isArray(result.data) || result.data.length > 100) throw Error('Invalid Meta form listing');
    for (const raw of result.data) {
      const snapshot = normalizeFormMetadata(raw, pageId);
      if (seen.has(snapshot.formId)) throw Error('Duplicate Meta form listing');
      seen.add(snapshot.formId); forms.push(snapshot);
    }
    const paging = result.paging as { cursors?: { after?: unknown }; next?: unknown } | undefined;
    if (!paging?.next) return forms;
    const next = paging.cursors?.after;
    if (typeof next !== 'string' || !next || next.length > 500 || next === cursor) throw Error('Invalid Meta form cursor');
    cursor = next;
  }
  throw Error('Meta form discovery exceeded safe page limit');
}

/** Exact form lookup for an unknown signed webhook event. */
export async function discoverOneForm(formId: string, pageId: string, authorizedPages: ReadonlySet<string>, env: Environment, fetcher: typeof fetch = fetch): Promise<FormSnapshot> {
  const { version, token, proof } = graphContext(pageId, authorizedPages, env);
  if (!validId(formId)) throw Error('Invalid Meta form ID');
  const url = new URL(`https://graph.facebook.com/${version}/${formId}`);
  url.searchParams.set('fields', fields);
  url.searchParams.set('appsecret_proof', proof);
  const result = await graphGet(url, token, fetcher);
  if (result.id !== formId || result.page_id !== pageId) throw Error('Meta form does not belong to authorized Page');
  return normalizeFormMetadata(result, pageId);
}
