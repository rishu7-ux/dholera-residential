import {documentReleaseGates} from './policy';
import {documentCollectionMode,approvedScannerFreeRiskAcceptance} from './document-policy';
import {approvedBrokerPolicy} from './company-policy';
import {maxDocumentBytes} from './document-limits';
export {maxDocumentBytes} from './document-limits';
export function documentType(bytes:Uint8Array):'pdf'|'jpeg'|'png'|null{
 if(!bytes.length||bytes.length>maxDocumentBytes)return null;
 if(Buffer.from(bytes.subarray(0,5)).equals(Buffer.from('%PDF-')))return 'pdf';
 if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'jpeg';
 if(Buffer.from(bytes.subarray(0,8)).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
 return null;
}
export function assertDocumentCollectionEnabled(){const {mode}=documentCollectionState();if(!mode)throw Error('Approved company policy, private storage and an authorized document security mode are required');return mode;}
export function documentCollectionState(){let mode=documentCollectionMode(documentReleaseGates());if(mode==='validated-unscanned'){const risk=approvedScannerFreeRiskAcceptance(),policy=approvedBrokerPolicy();if(!risk||!policy||risk.registrationPolicyVersion!==policy.version||risk.consentVersion!==policy.consentVersion)mode=null;}return {enabled:mode!==null,mode};}
// Structural validation never establishes malware freedom. Scanner-free files
// require a separately recorded company decision and remain labelled unscanned.
