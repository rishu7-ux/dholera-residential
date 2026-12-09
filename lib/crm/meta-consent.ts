/** Provider responses are evidence, not permission for unrelated marketing. */
export type MetaConsentEvidence = {
 version: 1;
 formId: string;
 disclosureVersion: string;
 privacyPolicyUrl: string;
 basis: 'provider-checkbox-response' | 'exported-contact-question';
 question?: {fieldKey:string;answer:string;affirmativeAnswer:string;disclosureSha256:string};
 responses: {checkboxKey: string; checked: boolean}[];
 retrievedAt: string;
 providerCreatedAt?: string;
};
export function metaConsentEvidence(formId:string,raw:unknown,policiesJson:string|undefined,createdAt?:string):MetaConsentEvidence {
 let policies:Record<string,{disclosureVersion?:unknown;privacyPolicyUrl?:unknown;requiredCheckboxKeys?:unknown}>;
 try { policies=JSON.parse(policiesJson||'{}'); } catch { throw Error('Meta form consent policy unavailable'); }
 const policy=policies?.[formId];
 if(!policy||typeof policy.disclosureVersion!=='string'||!policy.disclosureVersion.trim()||policy.disclosureVersion.length>180||typeof policy.privacyPolicyUrl!=='string'||policy.privacyPolicyUrl!=='https://omanaprojects.com/privacy-policy'||!Array.isArray(policy.requiredCheckboxKeys)||!policy.requiredCheckboxKeys.length||policy.requiredCheckboxKeys.length>20||policy.requiredCheckboxKeys.some(k=>typeof k!=='string'||!k.length||k.length>180))throw Error('Meta form consent policy unavailable');
 if(!Array.isArray(raw)||raw.length>20)throw Error('Meta consent response missing or invalid');
 const seen=new Set<string>();
 const responses=raw.map((row:unknown)=>{
  const item=row as {checkbox_key?:unknown;is_checked?:unknown}|null;
  if(!item||typeof item.checkbox_key!=='string'||!item.checkbox_key.length||item.checkbox_key.length>180||seen.has(item.checkbox_key))throw Error('Meta consent response invalid');
  seen.add(item.checkbox_key);
  const value=item.is_checked;
  if(!['1','0','',true,false,1,0].includes(value as string|boolean|number))throw Error('Meta consent response invalid');
  return {checkboxKey:item.checkbox_key,checked:value==='1'||value===true||value===1};
 });
 if(policy.requiredCheckboxKeys.some(key=>!responses.some(r=>r.checkboxKey===key&&r.checked)))throw Error('Required Meta contact consent is not confirmed');
 if(createdAt!==undefined&&!Number.isFinite(Date.parse(createdAt)))throw Error('Meta lead timestamp invalid');
 return {version:1,formId,disclosureVersion:policy.disclosureVersion,privacyPolicyUrl:policy.privacyPolicyUrl,basis:'provider-checkbox-response',responses,retrievedAt:new Date().toISOString(),...(createdAt?{providerCreatedAt:createdAt}:{})};
}
