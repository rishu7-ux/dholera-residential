import {registrationDocumentRequirements} from './document-applicability';
import {approvedBrokerPolicy} from './company-policy';
import {validateRegistrationDocuments} from './submission-policy';
import {assertDocumentCollectionEnabled} from './documents';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { brokerDatabase } from './runtime';
import { digest, otp, documentReleaseGates } from './policy';
import { deliverBrokerMessage, type BrokerDelivery } from './mail';
type State=Awaited<ReturnType<typeof brokerDatabase>>;
export const draftSchema=z.object({name:z.string().trim().min(1).max(120),agencyName:z.string().trim().min(1).max(160),businessType:z.enum(['proprietorship','partnership','llp','company','individual']).optional(),gstRegistrationStatus:z.enum(['registered','not-registered']).optional(),gstNonRegistrationDeclaration:z.boolean().default(false),registrationNumber:z.string().max(80).default(''),gst:z.string().trim().toUpperCase().refine(value=>!value||/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(value),'Invalid GST number').default(''),pan:z.string().trim().toUpperCase().refine(value=>!value||/^[A-Z]{5}\d{4}[A-Z]$/.test(value),'Invalid PAN number').default(''),rera:z.string().trim().refine(value=>!value||/^[A-Za-z0-9/._ -]{2,80}$/.test(value),'Invalid RERA registration number').default(''),address:z.string().trim().min(1).max(500),city:z.string().max(100).default(''),state:z.string().max(100).default(''),postalCode:z.string().max(10).default(''),phone:z.string().regex(/^(?:\+?91[ -]?)?[6-9]\d{9}$/).transform(value=>value.replace(/\D/g,'').slice(-10)),email:z.email(),consent:z.boolean().default(false)}).strict();
// Drafts may be saved before every registration field is complete. Submission
// still uses draftSchema, and uploaded documents still require current consent.
export const draftSaveSchema=draftSchema.partial().extend({
 name:z.string().max(120),agencyName:z.string().max(160),address:z.string().max(500),phone:z.string().max(20),
 businessType:draftSchema.shape.businessType,email:z.email(),consent:z.boolean().default(false),
});
export async function registrationSession(state:State,raw:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(raw))return null;
 const privateRecord=await state.db.collection('crm-broker-private').findOne({sessionHash:digest(raw),sessionExpiresAt:{$gt:new Date()}});
 if(!privateRecord||!await state.db.collection('crm-brokers').findOne({_id:privateRecord.broker,deletedAt:{$exists:false}},{projection:{_id:1}}))return null;
 return privateRecord;
}
export async function requestOtp(state:State,token:string,deliver:BrokerDelivery=deliverBrokerMessage){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))return 'invalid' as const;
 const now=new Date(),tokenHash=digest(token),previous=await state.db.collection('crm-broker-private').findOne({tokenHash},{projection:{otpHash:1}});let code=otp();
 while(previous?.otpHash===digest(`${tokenHash}:${code}`))code=otp();
 const p=await state.db.collection('crm-broker-private').findOneAndUpdate({tokenHash,tokenExpiresAt:{$gt:now},failedAttempts:{$lt:5},$and:[{$or:[{otpSendCount:{$exists:false}},{otpSendCount:{$lt:5}}]},{$or:[{lastOtpAt:{$exists:false}},{lastOtpAt:{$lte:new Date(Date.now()-60000)}}]}]},{$set:{otpHash:digest(`${tokenHash}:${code}`),otpExpiresAt:new Date(Date.now()+300000),lastOtpAt:now},$inc:{otpSendCount:1}},{returnDocument:'after'});
 if(!p){const previous=await state.db.collection('crm-broker-private').findOne({tokenHash},{projection:{tokenExpiresAt:1,failedAttempts:1,otpSendCount:1,lastOtpAt:1}});if(!previous)return 'invalid' as const;if(new Date(previous.tokenExpiresAt).getTime()<=now.getTime())return 'expired' as const;if((previous.failedAttempts||0)>=5||(previous.otpSendCount||0)>=5)return 'limit' as const;return 'cooldown' as const;}
 const b=await state.db.collection('crm-brokers').findOne({_id:p.broker,deletedAt:{$exists:false},status:{$in:['invited','in-progress']}});
 if(!b)return 'invalid' as const;
 const status=await deliver({to:String(b.email),kind:'otp',value:code});
 await state.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,type:'otp-email-'+status,createdAt:now,updatedAt:now});
 return status;
}
export async function verifyOtp(state:State,token:string,code:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token)||!/^\d{6}$/.test(code))return null;
 const session=state.client.startSession();const raw=randomBytes(32).toString('base64url');let verified=false;
 try{await session.withTransaction(async()=>{
 verified=false;
 const tokenHash=digest(token),now=new Date();
 // Every attempted verification consumes budget atomically, including concurrent failures.
 const p=await state.db.collection('crm-broker-private').findOneAndUpdate({tokenHash,tokenExpiresAt:{$gt:now},otpExpiresAt:{$gt:now},failedAttempts:{$lt:5}},{$inc:{failedAttempts:1}},{session,returnDocument:'before'});
 if(!p)return;
 const {sameDigest}=await import('./policy');if(!sameDigest(String(p.otpHash||''),digest(`${tokenHash}:${code}`)))return;
 const b=await state.db.collection('crm-brokers').findOne({_id:p.broker,deletedAt:{$exists:false},status:{$in:['invited','in-progress','registered','submitted','correction-required','approved','rejected']}},{session});if(!b)return;
 await state.db.collection('crm-broker-private').updateOne({_id:p._id,tokenHash},{$set:{sessionHash:digest(raw),sessionExpiresAt:new Date(Date.now()+30*60000)},$unset:{tokenHash:'',otpHash:'',otpExpiresAt:''}},{session});
 await state.db.collection('crm-brokers').updateOne({_id:b._id,deletedAt:{$exists:false}},{$set:{status:b.status==='invited'?'in-progress':b.status,updatedAt:now},$inc:{revision:1}},{session});
 await state.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,type:'email-verified',createdAt:now,updatedAt:now},{session});verified=true;
 });}finally{await session.endSession()}return verified?raw:null;
}
export async function saveDraft(state:State,rawSession:string,input:unknown,submit:boolean){
 const parsed=submit?draftSchema.parse(input):draftSaveSchema.parse(input);const approvedPolicy=approvedBrokerPolicy();const gates=documentReleaseGates();
 const required=approvedPolicy?(submit||parsed.consent?registrationDocumentRequirements(approvedPolicy,parsed):[...approvedPolicy.requiredDocuments[parsed.businessType||'individual']]):[];
 // No real sensitive identifiers or legal consent are collected until policies are approved.
 if(!gates.approvedKycPolicy&&(parsed.pan||parsed.gst||parsed.rera||parsed.registrationNumber))throw Error('KYC identifiers are disabled pending approved policy');
 if(submit){if(!parsed.consent||!approvedPolicy)throw Error('Approved registration policy and consent are required');if(!approvedPolicy.optionalDocuments)assertDocumentCollectionEnabled();}
 const session=state.client.startSession();try{await session.withTransaction(async()=>{
 const p=await registrationSession(state,rawSession);if(!p)throw Error('Registration session expired');
 // Updating the session document inside the transaction prevents a revoked session from racing a save.
 const secure=await state.db.collection('crm-broker-private').findOneAndUpdate({_id:p._id,sessionHash:digest(rawSession),sessionExpiresAt:{$gt:new Date()}},{$set:{draft:parsed,...(approvedPolicy?{requiredDocuments:required,policyVersion:approvedPolicy.version,...(parsed.consent?{consentVersion:approvedPolicy.consentVersion,consentRecordedAt:new Date()}:{})}:{}),updatedAt:new Date()},$inc:{draftRevision:1}},{session});if(!secure)throw Error('Registration session expired');
 const b=await state.db.collection('crm-brokers').findOneAndUpdate({_id:p.broker,deletedAt:{$exists:false},status:{$in:['in-progress','correction-required']}},{$set:{...(submit?{status:'registered',submittedAt:new Date()}:{}),updatedAt:new Date()},$inc:{revision:1}},{session,returnDocument:'after'});if(!b)throw Error('Application is not editable');if(parsed.email.trim().toLowerCase()!==String(b.email).toLowerCase())throw Error('Verified email cannot be changed');
 await state.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,type:submit?'registration-submitted':'draft-saved',createdAt:new Date(),updatedAt:new Date()},{session});
 if(submit){
  const documents=await state.db.collection('crm-broker-documents').find({broker:b._id,current:true},{session}).toArray();
  if(documents.some(doc=>!(required.includes(doc.kind)||approvedPolicy?.optionalDocuments?.some(kind=>kind===doc.kind)||['signed-form','incorporation'].includes(doc.kind))))throw Error('Remove documents not applicable to this business type');
  validateRegistrationDocuments(documents,required);
  // The invitation owns assignment. External input cannot choose or change it.
  const office=b.office?await state.db.collection('crm-offices').findOne({_id:b.office,active:true},{session}):null;
  const individual=!b.office&&!b.team?await state.db.collection('users').findOne({_id:b.assignedSalesperson,role:'salesperson',salespersonType:'individual',active:true,office:null,team:null},{session}):null;
  if(!office&&!individual)throw Error('Registration scope unavailable');
  let brokerId=b.brokerId;
  if(!brokerId){
   const scopeId=String(office?._id||individual!._id).toUpperCase();
   const prefix=office?.code==='noida'?'NOI':office?.code==='ahmedabad'?'AHM':office?`O${scopeId}`:`I${scopeId}`;
   const counterId=office?office._id:`individual:${individual!._id}`;
   const counter=await state.db.collection<{_id:typeof counterId;sequence:number}>('crm-broker-counters').findOneAndUpdate({_id:counterId},{$inc:{sequence:1}},{upsert:true,returnDocument:'after',session});if(!counter||!Number.isSafeInteger(counter.sequence)||counter.sequence<1)throw Error('Broker ID unavailable');
   brokerId=`OMN-${prefix}-BR-${String(counter.sequence).padStart(4,'0')}`;
   await state.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,type:'broker-id-generated',details:{brokerId},createdAt:new Date(),updatedAt:new Date()},{session});
  }
  const details={name:parsed.name,agencyName:parsed.agencyName,businessType:parsed.businessType||'',address:parsed.address,city:parsed.city,state:parsed.state,postalCode:parsed.postalCode,phone:parsed.phone,email:parsed.email};
  await state.db.collection('crm-brokers').updateOne({_id:b._id,deletedAt:{$exists:false},status:'registered'},{$set:{brokerId,name:parsed.name,agencyName:parsed.agencyName,phone:parsed.phone,registrationDetails:details}},{session});
  await state.db.collection('crm-broker-private').updateOne({_id:p._id},{$set:{consentVersion:approvedPolicy!.consentVersion,consentRecordedAt:new Date()}},{session});
 }
 // Keep the authenticated read-only session so the broker sees submission success.
 // Further edits/uploads are denied by the submitted state; logout still revokes it.
 });}finally{await session.endSession()}
}
