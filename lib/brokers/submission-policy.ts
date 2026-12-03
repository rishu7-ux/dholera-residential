import {trustedScan,type ScanReceipt} from './document-security';
import {brokerDocumentCatalog} from './document-catalog';
import {acceptedUnscannedDocument,approvedScannerFreeRiskAcceptance} from './document-policy';
/** No human verification. Every document needs a valid security provenance. */
export function validateRegistrationDocuments(documents:Record<string,unknown>[],required:readonly string[],now=Date.now()){
 if(new Set(required).size!==required.length||required.some(kind=>!brokerDocumentCatalog.some(value=>value.kind===kind)))throw Error('Document requirements unavailable');
 for(const doc of documents){
  const hash=doc.sha256,receipt=doc.scanReceipt as ScanReceipt|undefined;
  const scanned=doc.scanStatus==='clean'&&typeof hash==='string'&&doc.scanSha256===hash&&!!receipt&&receipt.verdict==='clean'&&trustedScan(receipt,hash,now);
  const unscanned=acceptedUnscannedDocument(doc,approvedScannerFreeRiskAcceptance(),now);
  if(doc.retentionPurgedAt||(!scanned&&!unscanned)||!doc.encrypted||!doc.nonce||!doc.tag)throw Error('Required document security checks incomplete');
 }
 for(const kind of required){
  const current=documents.filter(doc=>doc.kind===kind&&doc.current===true);
  if(current.length!==1)throw Error('Required document unavailable');
  const doc=current[0],hash=doc.sha256,receipt=doc.scanReceipt as ScanReceipt|undefined;
  const scanned=doc.scanStatus==='clean'&&typeof hash==='string'&&doc.scanSha256===hash&&!!receipt&&receipt.verdict==='clean'&&trustedScan(receipt,hash,now);
  const unscanned=acceptedUnscannedDocument(doc,approvedScannerFreeRiskAcceptance(),now);
  if(doc.retentionPurgedAt||(!scanned&&!unscanned)||!doc.encrypted||!doc.nonce||!doc.tag)throw Error('Required document security checks incomplete');
 }
}
