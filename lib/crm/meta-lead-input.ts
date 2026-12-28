import type {MetaConsentEvidence} from './meta-consent';
import type {FormRoute} from './meta-dynamic-form-policy';
import {createHash} from 'node:crypto';
export type InternalMetaLead={externalLeadId:string;name:string;phone:string;email?:string;campaignId?:string;campaignName?:string;adSetName?:string;adName?:string;project?:string;city?:string;state?:string;plotBudget?:string;visitPreference?:string;purchaseTiming?:string;formId?:string;consent:boolean;consentEvidence?:MetaConsentEvidence;adId?:string;adSetId?:string;formName?:string;platform?:string;isOrganic?:boolean;providerCreatedAt?:string;ingestionChannel?:'google-sheets';formPolicyRoute?:FormRoute};
export const metaKey=(id:string)=>{const h=createHash('sha256').update(`omana-meta-v1:${id}`).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`};
export function validateInternalMetaLead(v:InternalMetaLead){
 if(!/^[\w-]{1,160}$/.test(v.externalLeadId)||!v.name?.trim()||!/^\+?[\d\s()-]{8,20}$/.test(v.phone)||v.consent!==true)throw Error('Invalid lead or missing consent');
 if(v.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))throw Error('Invalid email');
 if([v.campaignId,v.campaignName,v.adSetName,v.adName,v.project,v.city,v.state,v.plotBudget,v.visitPreference,v.purchaseTiming,v.formId].some(x=>x&&x.length>180))throw Error('Campaign field too long');
}
