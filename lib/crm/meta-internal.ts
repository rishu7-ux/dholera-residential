import {isExcludedMetaDiagnosticLead} from './meta-synthetic-exclusions';
import {assertProductionSheetsDatabase} from './meta-sheets-production';
import {normalizeMetaPhone,metaPhoneAliases} from './meta-normalize';
import {admitMetaTestLead,metaLeadAllowedInEnvironment} from './meta-test-scope';
import {dynamicMetaAdmissionStart} from './meta-dynamic-flow';
import mongoose from 'mongoose';
import connectDB from '../mongodb';
import {ingestCentralLead} from './ingest';
import {metaKey,validateInternalMetaLead,type InternalMetaLead} from './meta-lead-input';
import type {FormRoute} from './meta-dynamic-form-policy';
/** Internal TEST workflow. No public write route, webhook, Graph API or account credentials. */
export async function ingestInternalMetaLead(input:InternalMetaLead, route?:FormRoute){
 if(process.env.VERCEL_ENV==='production'||process.env.META_INTERNAL_TEST_INGEST!=='1')throw Error('Meta ingestion unavailable');
 return ingestVerifiedMetaLead(input,route);
}
/** Shared ingestion; callers must authenticate their trusted source before invoking. */
export async function ingestVerifiedMetaLead(input:InternalMetaLead, route:FormRoute|undefined=input.formPolicyRoute){
 validateInternalMetaLead(input);if(isExcludedMetaDiagnosticLead(input.externalLeadId))throw Error('Synthetic diagnostic lead excluded');
 // The dynamic signed webhook and exact-ID retrieval path already verify Meta
 // test-lead membership. Do not reapply the legacy per-form environment allowlist.
 const admitted=input.ingestionChannel==='google-sheets'?metaLeadAllowedInEnvironment(input.externalLeadId,process.env):
  input.formPolicyRoute&&process.env.META_DYNAMIC_FORMS_ENABLED==='1'?dynamicMetaAdmissionStart(process.env)!==null:
  await admitMetaTestLead(input.externalLeadId,process.env);
 if(!admitted)throw Error('Lead not approved for synthetic TEST');
 await connectDB();const db=mongoose.connection.db;if(!db)throw Error('CRM database unavailable');if(input.ingestionChannel==='google-sheets'&&process.env.VERCEL_ENV==='production')assertProductionSheetsDatabase(process.env,db.databaseName);
 const phone=normalizeMetaPhone(input.phone);const email=input.email?.trim().toLowerCase();
 const duplicate=await db.collection('central-leads').findOne({$or:[{idempotencyKey:metaKey(input.externalLeadId)},{phone:{$in:metaPhoneAliases(phone)}},...(email?[{email}]:[])]},{projection:{_id:1}});
 if(duplicate)return{id:String(duplicate._id),duplicate:true,assigned:false};
 return ingestCentralLead({name:input.name.trim(),phone,email,website:'omana-projects',leadType:'meta-ads',source:'Meta Ads',project:input.project,budget:input.plotBudget,message:input.visitPreference?`Visit preference: ${input.visitPreference}`:undefined,consent:true,metaContactDedupe:true,metaPhoneAliases:metaPhoneAliases(phone),assignmentScope:input.ingestionChannel==='google-sheets'?undefined:route?'meta-policy':'meta-offices',metaRoute:route,idempotencyKey:metaKey(input.externalLeadId),attribution:{provider:'meta',ingestionChannel:input.ingestionChannel,adId:input.adId,adSetId:input.adSetId,formName:input.formName,platform:input.platform,isOrganic:input.isOrganic,providerCreatedAt:input.providerCreatedAt,consentEvidence:input.consentEvidence,formId:input.formId,city:input.city,state:input.state,plotBudget:input.plotBudget,visitPreference:input.visitPreference,purchaseTiming:input.purchaseTiming,externalLeadId:input.externalLeadId,campaignId:input.campaignId,campaignName:input.campaignName,adSetName:input.adSetName,adName:input.adName}});
}
