import mongoose from 'mongoose';
import type {brokerDatabase} from './runtime';
import {assertDocumentCollectionEnabled} from './documents';
import {validateDocument,encryptDocument,decryptDocument,documentAAD,documentKey,sha256,trustedScan,encryptedDocumentBytes,type ScanReceipt} from './document-security';
import {configuredScanner} from './malware-scanner';
import {assertRetainedDocumentReadable} from './retention';
import {approvedBrokerPolicy} from './company-policy';
import {acceptedUnscannedDocument,approvedScannerFreeRiskAcceptance,fileValidationPolicyVersion,validScannerFreeAcceptance,unscannedDocumentWarning} from './document-policy';
type Base=Awaited<ReturnType<typeof brokerDatabase>>;
type State=Omit<Base,'objectId'>&{objectId:(id:string)=>ReturnType<Base['objectId']>};
export type DocumentPrincipal={type:'staff'|'external';filter:Record<string,unknown>;id?:string;role:string;sessionHash?:string};
export const documentKinds=['signed-form','incorporation','identity','pan','cancelled-cheque','gst','rera'] as const;
const uuid=(id:string)=>/^[a-f\d]{24}$/i.test(id);
const buffer=encryptedDocumentBytes;
function staff(p:DocumentPrincipal){if(p.type!=='staff'||!p.id||!['super-admin','team-leader'].includes(p.role))throw Error('Document verification denied')}
export function documentDownloadHeaders(mime:string,kind:string,extension:string,disposition:'attachment'|'inline'='attachment'){
 if(!['application/pdf','image/jpeg','image/png'].includes(mime)||!documentKinds.some(v=>v===kind)||!['pdf','jpg','png'].includes(extension))throw Error('Invalid document metadata');
 if(!['attachment','inline'].includes(disposition))throw Error('Invalid disposition');
 return {'Content-Type':mime,'Content-Disposition':`${disposition}; filename="omana-${kind}.${extension}"`,'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'; frame-ancestors 'none'",'X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'};
}
async function principalBroker(s:State,p:DocumentPrincipal,id:string,session:mongoose.mongo.ClientSession,editable=false){
 if(!uuid(id))throw Error('Document access denied');
 if(p.type==='staff')staff(p);
 if(p.type==='external'){
  if(!p.sessionHash)throw Error('Registration authentication required');
  const locked=await s.db.collection('crm-broker-private').findOneAndUpdate({broker:s.objectId(id),sessionHash:p.sessionHash,sessionExpiresAt:{$gt:new Date()}},{$inc:{documentAccessSerial:1}},{session});if(!locked)throw Error('Registration session expired');
 }
 const broker=await s.db.collection('crm-brokers').findOneAndUpdate({$and:[p.filter,{_id:s.objectId(id),deletedAt:{$exists:false}},...(editable?[{status:{$in:['in-progress','correction-required']}}]:[])]},{$inc:{documentAccessSerial:1}},{session,returnDocument:'after'});
 if(!broker)throw Error('Document access denied');return broker;
}
export function documentActivityActor(s:Pick<State,'objectId'>,p:Pick<DocumentPrincipal,'id'|'role'>){return {actorRole:p.role,...(p.id?{actor:s.objectId(p.id)}:{})}}
export async function uploadDocument(s:State,p:DocumentPrincipal,brokerId:string,kind:string,bytes:Buffer,name:string,mime:string,revision:number){
 const mode=assertDocumentCollectionEnabled(),risk=approvedScannerFreeRiskAcceptance();
 if(p.type!=='external'||!documentKinds.some(k=>k===kind)||!Number.isInteger(revision)||revision<0)throw Error('Document upload denied');
 const file=validateDocument(bytes,name,mime),key=documentKey(process.env),scan=mode==='validated-unscanned'?null:configuredScanner(process.env);
 const id=s.objectId(new mongoose.mongo.ObjectId().toHexString()),now=new Date(),sealed=encryptDocument(file.bytes,key,documentAAD(brokerId,String(id),kind));
 const session=s.client.startSession();try{await session.withTransaction(async()=>{
 const b=await principalBroker(s,p,brokerId,session,true);
 if(b.revision!==revision)throw Error('Application changed. Refresh before uploading');
 const privateRecord=await s.db.collection('crm-broker-private').findOne({broker:b._id},{session});
 const policy=approvedBrokerPolicy();
 if(!policy||privateRecord?.draft?.consent!==true||privateRecord.policyVersion!==policy.version||privateRecord.consentVersion!==policy.consentVersion)throw Error('Current approved document privacy consent is required');
 if(!Array.isArray(privateRecord?.requiredDocuments)||!(policy.optionalDocuments?.some(item=>item===kind)||privateRecord.requiredDocuments.includes(kind)))throw Error('Document not allowed by approved business policy');
 if(mode==='validated-unscanned'&&(!validScannerFreeAcceptance(risk)||risk.registrationPolicyVersion!==policy.version||risk.consentVersion!==policy.consentVersion))throw Error('Company scanner-free risk decision is not current');
 const previous=await s.db.collection('crm-broker-documents').updateMany({broker:b._id,kind,current:true},{$set:{current:false,replacedAt:now}},{session});
 await s.db.collection('crm-broker-documents').insertOne({_id:id,broker:b._id,office:b.office,team:b.team,kind,originalName:name,storageKey:String(id),current:true,scanStatus:mode==='validated-unscanned'?'unscanned':'quarantined',...(mode==='validated-unscanned'?{documentSecurityMode:mode,validationStatus:'passed',validatedAt:now,validationSha256:file.sha256,validationPolicyVersion:fileValidationPolicyVersion,riskAcceptanceReference:risk!.decisionReference,riskAcceptanceVersion:risk!.version,registrationPolicyVersion:policy.version,validationConsentVersion:policy.consentVersion}:{}),sha256:file.sha256,mime:file.mime,extension:file.extension,byteLength:file.bytes.length,...sealed,keyVersion:process.env.BROKER_KYC_KEY_VERSION||'v1',createdAt:now,updatedAt:now},{session});
 await s.db.collection('crm-brokers').updateOne({_id:b._id,revision},{$inc:{revision:1},$set:{updatedAt:now}},{session});
 await s.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,...documentActivityActor(s,p),type:previous.modifiedCount?'document-replaced':'document-uploaded',details:{document:String(id),kind},createdAt:now,updatedAt:now},{session});
 if(mode==='validated-unscanned')await s.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,actorRole:'system',type:'document-validated-unscanned',details:{document:String(id),kind,riskAcceptanceReference:risk!.decisionReference,validationPolicyVersion:fileValidationPolicyVersion},createdAt:now,updatedAt:now},{session});
 });}finally{await session.endSession()}
 if(mode==='validated-unscanned')return {id:String(id),kind,scanStatus:'unscanned'};
 let receipt:ScanReceipt|undefined;
 try{receipt=await scan!(file.bytes);if(!trustedScan(receipt,file.sha256))throw Error('Invalid scan result')}catch{receipt=undefined}
 const scanStatus=receipt?.verdict==='clean'?'clean':receipt?.verdict==='infected'?'infected':'failed';
 // A scan exception, timeout, infected or unscannable file can never become clean.
 const scanSession=s.client.startSession();try{await scanSession.withTransaction(async()=>{
 const b=await s.db.collection('crm-brokers').findOne({_id:s.objectId(brokerId)},{session:scanSession});if(!b)throw Error('Application unavailable');
 const updated=await s.db.collection('crm-broker-documents').updateOne({_id:id,sha256:file.sha256,scanStatus:'quarantined'},{$set:{scanStatus,...(receipt?{scanReceipt:receipt,scanSha256:receipt.sha256}:{}),updatedAt:new Date()}},{session:scanSession});
 if(updated.modifiedCount!==1)throw Error('Scan state changed');
 await s.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,actorRole:'system',type:'document-scan-'+scanStatus,details:{document:String(id),kind},createdAt:new Date(),updatedAt:new Date()},{session:scanSession});
 });}finally{await scanSession.endSession()}
 return {id:String(id),kind,scanStatus};
}
export async function listDocuments(s:State,p:DocumentPrincipal,id:string){
 assertDocumentCollectionEnabled();const session=s.client.startSession();try{return await session.withTransaction(async()=>{const b=await principalBroker(s,p,id,session);return s.db.collection('crm-broker-documents').find({broker:b._id,current:true},{session,projection:{kind:1,originalName:1,scanStatus:1,byteLength:1,mime:1,createdAt:1}}).toArray()})}finally{await session.endSession()}
}
export async function removeDocument(s:State,p:DocumentPrincipal,brokerId:string,documentId:string,revision:number){
 assertDocumentCollectionEnabled();if(p.type!=='external'||!uuid(documentId)||!Number.isInteger(revision)||revision<0)throw Error('Document removal denied');
 const session=s.client.startSession();try{await session.withTransaction(async()=>{
  const b=await principalBroker(s,p,brokerId,session,true);if(b.revision!==revision)throw Error('Application changed');
  const now=new Date(),removed=await s.db.collection('crm-broker-documents').findOneAndUpdate({_id:s.objectId(documentId),broker:b._id,current:true},{$set:{current:false,removedAt:now,updatedAt:now}},{session,returnDocument:'after'});
  if(!removed)throw Error('Document unavailable');
  const changed=await s.db.collection('crm-brokers').updateOne({_id:b._id,revision},{$inc:{revision:1},$set:{updatedAt:now}},{session});if(changed.modifiedCount!==1)throw Error('Application changed');
  await s.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,...documentActivityActor(s,p),type:'document-removed',details:{document:documentId,kind:removed.kind},createdAt:now,updatedAt:now},{session});
 });}finally{await session.endSession()}
}
export async function readDocument(s:State,p:DocumentPrincipal,brokerId:string,documentId:string,disposition:'attachment'|'inline'='attachment'){
 assertDocumentCollectionEnabled();if(!uuid(documentId))throw Error('Document access denied');
 const key=documentKey(process.env),session=s.client.startSession();try{return await session.withTransaction(async()=>{
 const b=await principalBroker(s,p,brokerId,session);
 const d=await s.db.collection('crm-broker-documents').findOne({_id:s.objectId(documentId),broker:b._id,current:true,scanStatus:{$in:['clean','unscanned']}},{session});
 if(!d||d.keyVersion!==(process.env.BROKER_KYC_KEY_VERSION||'v1'))throw Error('Document unavailable');
 const unscanned=acceptedUnscannedDocument(d);
 const scanned=d.scanStatus==='clean'&&d.scanSha256===d.sha256&&!!d.scanReceipt&&d.scanReceipt.verdict==='clean'&&trustedScan(d.scanReceipt as ScanReceipt,d.sha256,Date.parse(d.scanReceipt.scannedAt));
 if(!unscanned&&!scanned)throw Error('Document security provenance unavailable');
 assertRetainedDocumentReadable(d,b);
 const bytes=decryptDocument({encrypted:buffer(d.encrypted),nonce:buffer(d.nonce),tag:buffer(d.tag)},key,documentAAD(brokerId,documentId,String(d.kind)));
 if(sha256(bytes)!==d.sha256)throw Error('Document integrity check failed');
 if(unscanned)validateDocument(bytes,String(d.originalName||`omana-${d.kind}.${d.extension}`),String(d.mime));
 await s.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,...documentActivityActor(s,p),type:'document-accessed',details:{document:documentId,kind:d.kind},createdAt:new Date(),updatedAt:new Date()},{session});
 return {bytes,headers:{...documentDownloadHeaders(String(d.mime),String(d.kind),String(d.extension),disposition),'X-Omana-Document-Scan-Status':unscanned?'unscanned':'scanned-clean',...(unscanned?{'X-Omana-Document-Security-Notice':unscannedDocumentWarning}:{})}};
 })}finally{await session.endSession()}
}
export async function verifyDocument(s:State,p:DocumentPrincipal,brokerId:string,documentId:string,remarks:string){
 assertDocumentCollectionEnabled();staff(p);if(!uuid(documentId)||!remarks.trim()||remarks.length>2000)throw Error('Verification remarks required');
 const session=s.client.startSession();try{await session.withTransaction(async()=>{
 const b=await principalBroker(s,p,brokerId,session);if(b.status!=='pending-verification')throw Error('Application not awaiting verification');
 const d=await s.db.collection('crm-broker-documents').findOne({_id:s.objectId(documentId),broker:b._id,current:true,scanStatus:'clean'},{session});
 if(!d||d.sha256!==d.scanSha256||!d.scanReceipt||!trustedScan(d.scanReceipt as ScanReceipt,d.sha256,Date.parse(d.scanReceipt.scannedAt)))throw Error('Security checks incomplete');
 assertRetainedDocumentReadable(d,b);
 if(d.verifiedBy&&d.verifiedSha256===d.sha256)return;
 const now=new Date();await s.db.collection('crm-broker-documents').updateOne({_id:d._id,sha256:d.sha256,current:true},{$set:{verifiedBy:s.objectId(p.id!),verifiedRole:p.role,verifiedAt:now,verifiedSha256:d.sha256,remarks}},{session});
 await s.db.collection('crm-brokers').updateOne({_id:b._id},{$inc:{revision:1},$set:{updatedAt:now}},{session});
 await s.db.collection('crm-broker-activities').insertOne({broker:b._id,office:b.office,team:b.team,...documentActivityActor(s,p),type:'document-verified',details:{document:documentId,kind:d.kind,remarks},createdAt:now,updatedAt:now},{session});
 })}finally{await session.endSession()}
}
