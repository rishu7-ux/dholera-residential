import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discoverOneForm, discoverPageForms } from '../../lib/crm/meta-form-discovery';

const page = '553642847833834';
const env = { META_GRAPH_API_VERSION: 'v27.0', META_PAGE_ACCESS_TOKEN: 'synthetic-test-token', META_APP_SECRET: 'synthetic-test-secret' };
const form = (id: string) => ({ id, page_id: page, name: `Synthetic ${id}`, status: 'ACTIVE',
  privacy_policy_url: 'https://omanaprojects.com/privacy-policy', phone_otp_verification_type: 'OTP_REQUIRED',
  questions: [{ key: 'full_name', label: 'Full name', type: 'FULL_NAME' }] });

test('discovery reads only authorized Page form metadata with bounded cursor pagination', async () => {
  const paths: string[] = [];
  const fetcher = (async (input: URL | RequestInfo) => {
    const url = new URL(String(input)); paths.push(url.pathname);
    assert.equal(url.hostname, 'graph.facebook.com');
    assert.equal(url.searchParams.get('fields')?.includes('questions'), true);
    const first = !url.searchParams.has('after');
    return Response.json(first ? { data: [form('1001')], paging: { next: 'not followed', cursors: { after: 'next' } } } : { data: [form('1002')] });
  }) as typeof fetch;
  const forms = await discoverPageForms(page, new Set([page]), env, fetcher);
  assert.deepEqual(forms.map(item => item.formId), ['1001', '1002']);
  assert.deepEqual(paths, [`/v27.0/${page}/leadgen_forms`, `/v27.0/${page}/leadgen_forms`]);
  await assert.rejects(() => discoverPageForms('999', new Set([page]), env, fetcher));
});

test('exact form metadata rejects cross-Page responses', async () => {
  const bad = (async () => Response.json({ ...form('1001'), page_id: '999' })) as typeof fetch;
  await assert.rejects(() => discoverOneForm('1001', page, new Set([page]), env, bad));
  const good = (async () => Response.json(form('1001'))) as typeof fetch;
  assert.equal((await discoverOneForm('1001', page, new Set([page]), env, good)).formId, '1001');
});

test('a Page listing keeps forms with missing OTP metadata pending instead of aborting discovery', async () => {
  const withoutOtp = form('1002') as Partial<ReturnType<typeof form>>;
  delete withoutOtp.phone_otp_verification_type;
  const withoutPrivacy = { ...form('1004'), privacy_policy_url: '' };
  const fetcher = (async () => Response.json({ data: [withoutOtp, form('1003'), withoutPrivacy] })) as typeof fetch;
  const forms = await discoverPageForms(page, new Set([page]), env, fetcher);
  assert.deepEqual(forms.map(item => item.formId), ['1002', '1003', '1004']);
  assert.equal(forms[0]?.otp, 'UNKNOWN');
  assert.equal(forms[1]?.otp, 'OTP_REQUIRED');
  assert.equal(forms[2]?.privacyPolicyUrl, '');
});
