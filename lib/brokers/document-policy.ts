import {brokerDeploymentMode} from './deployment-policy';
/** Explicit company decision only; neither a request nor an environment flag can approve risk. */
import {z} from 'zod';
export const fileValidationPolicyVersion='broker-file-validation-v1';
export const scannerFreeRiskAcceptanceSchema=z.object({
 version:z.literal('broker-scanner-free-v1'),decisionReference:z.string().trim().min(1).max(160),
 approvedBy:z.string().trim().min(1).max(160),approverAuthority:z.string().trim().min(1).max(160),
 approvedAt:z.iso.datetime(),expiresAt:z.iso.datetime(),projectId:z.literal('prj_BaMZLgjsftAewYTezNLEV0zG5v7A'),
 registrationPolicyVersion:z.string().trim().min(1).max(80),consentVersion:z.string().trim().min(1).max(80),
 acceptsUndetectedMalwareRisk:z.literal(true),acknowledgesValidationIsNotMalwareDetection:z.literal(true),
 acceptsPreviewAndDownloadedFileRisk:z.literal(true),requiresPatchedStaffDevices:z.literal(true),
 preservesEncryptionOtpRbacAndAudit:z.literal(true),
}).strict();
export type ScannerFreeRiskAcceptance=z.infer<typeof scannerFreeRiskAcceptanceSchema>;
export type DocumentSecurityMode='scanned'|'validated-unscanned';
// The v1 decision remains relevant only to documents already validated under
// that version. It cannot authorize a new upload or extend the 90-day expiry.
const historicalDocumentDecision:ScannerFreeRiskAcceptance={
 version:'broker-scanner-free-v1',decisionReference:'omana-broker-company-approval-v1-20261202',
 approvedBy:'Rishu Mishra',approverAuthority:'Recorded company delegation, Web Developer and authorized representative',
 approvedAt:'2026-12-02T08:59:54Z',expiresAt:'2027-03-02T08:59:54Z',
 projectId:'prj_BaMZLgjsftAewYTezNLEV0zG5v7A',registrationPolicyVersion:'broker-registration-policy-v1',
 consentVersion:'broker-document-privacy-v1',acceptsUndetectedMalwareRisk:true,
 acknowledgesValidationIsNotMalwareDetection:true,acceptsPreviewAndDownloadedFileRisk:true,
 requiresPatchedStaffDevices:true,preservesEncryptionOtpRbacAndAudit:true,
};
/** PENDING company approval. Keep null until separately authorized reviewed configuration. */
export function approvedScannerFreeRiskAcceptance():ScannerFreeRiskAcceptance|null{if(!brokerDeploymentMode(process.env))return null;return {"version":"broker-scanner-free-v1","decisionReference":"omana-broker-company-approval-v1-20261202","approvedBy":"Rishu Mishra","approverAuthority":"Recorded company delegation, Web Developer and authorized representative","approvedAt":"2026-12-02T13:00:14.040611Z","expiresAt":"2027-03-02T08:59:54Z","projectId":"prj_BaMZLgjsftAewYTezNLEV0zG5v7A","registrationPolicyVersion":"broker-registration-policy-v2","consentVersion":"broker-document-privacy-v2","acceptsUndetectedMalwareRisk":true,"acknowledgesValidationIsNotMalwareDetection":true,"acceptsPreviewAndDownloadedFileRisk":true,"requiresPatchedStaffDevices":true,"preservesEncryptionOtpRbacAndAudit":true};}
export function validScannerFreeAcceptance(value:unknown,now=Date.now()):value is ScannerFreeRiskAcceptance{
 const parsed=scannerFreeRiskAcceptanceSchema.safeParse(value);return parsed.success&&Date.parse(parsed.data.approvedAt)<=now&&Date.parse(parsed.data.expiresAt)>now&&Date.parse(parsed.data.expiresAt)>Date.parse(parsed.data.approvedAt);
}
export function documentCollectionMode(gates:Record<string,boolean>,acceptance:unknown=approvedScannerFreeRiskAcceptance(),now=Date.now()):DocumentSecurityMode|null{
 if(!['officialForm','approvedKycPolicy','approvedConsent','privateStorage'].every(key=>gates[key]===true))return null;
 if(gates.malwareScanner===true)return 'scanned';
 return validScannerFreeAcceptance(acceptance,now)?'validated-unscanned':null;
}
export function acceptedUnscannedDocument(document:Record<string,unknown>,acceptance:unknown=approvedScannerFreeRiskAcceptance(),now=Date.now()){
 if(!validScannerFreeAcceptance(acceptance,now))return false;
 const decision=document.registrationPolicyVersion===acceptance.registrationPolicyVersion&&document.validationConsentVersion===acceptance.consentVersion?acceptance:
  acceptance.registrationPolicyVersion==='broker-registration-policy-v2'&&acceptance.consentVersion==='broker-document-privacy-v2'&&
  document.registrationPolicyVersion===historicalDocumentDecision.registrationPolicyVersion&&document.validationConsentVersion===historicalDocumentDecision.consentVersion&&
  acceptance.decisionReference===historicalDocumentDecision.decisionReference&&validScannerFreeAcceptance(historicalDocumentDecision,now)?historicalDocumentDecision:null;
 if(!decision)return false;
 const validated=Date.parse(String(document.validatedAt||''));
 return document.scanStatus==='unscanned'&&document.documentSecurityMode==='validated-unscanned'&&document.validationStatus==='passed'&&document.validationPolicyVersion===fileValidationPolicyVersion&&typeof document.sha256==='string'&&/^[a-f\d]{64}$/.test(document.sha256)&&document.validationSha256===document.sha256&&document.riskAcceptanceReference===decision.decisionReference&&document.riskAcceptanceVersion===decision.version&&document.registrationPolicyVersion===decision.registrationPolicyVersion&&document.validationConsentVersion===decision.consentVersion&&Number.isFinite(validated)&&validated>=Date.parse(decision.approvedAt)&&validated<=now+60000&&!document.scanReceipt&&!document.scanSha256;
}
export const unscannedDocumentWarning='Unscanned document. File validation is not malware detection. Open only on a patched, protected device.';
