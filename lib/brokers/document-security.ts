import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {isUint8Array} from 'node:util/types';
import {documentType,maxDocumentBytes} from './documents';
export const sha256=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
/** Native MongoDB/Payload may deserialize Binary through a different BSON copy.
 * Preserve byte identity across driver packages; never coerce text/JSON. */
export function encryptedDocumentBytes(value:unknown):Buffer{
 if(Buffer.isBuffer(value)||isUint8Array(value))return Buffer.from(value);
 if(value&&typeof value==='object'&&'_bsontype' in value&&value._bsontype==='Binary'&&'value' in value&&typeof value.value==='function'){
  const bytes=value.value();if(Buffer.isBuffer(bytes)||isUint8Array(bytes))return Buffer.from(bytes);
 }
 throw Error('Invalid encrypted document');
}
export type ValidatedFile={bytes:Buffer;sha256:string;mime:'application/pdf'|'image/jpeg'|'image/png';extension:'pdf'|'jpg'|'png'};
export function validateDocument(bytes:Uint8Array,name:string,mime:string):ValidatedFile{
 if(!bytes.length||bytes.length>maxDocumentBytes)throw Error('Document must be between 1 byte and 4 MiB');
 if(name.length>180||/[\x00-\x1f/\\]/.test(name))throw Error('Invalid document filename');
 const kind=documentType(bytes),b=Buffer.from(bytes);
 const types={pdf:{mime:'application/pdf',extensions:['pdf'],extension:'pdf'},jpeg:{mime:'image/jpeg',extensions:['jpg','jpeg'],extension:'jpg'},png:{mime:'image/png',extensions:['png'],extension:'png'}} as const;
 if(!kind)throw Error('Only PDF, JPEG and PNG documents are supported');
 const type=types[kind],ext=name.split('.').at(-1)?.toLowerCase();
 if(!type.extensions.some(v=>v===ext)||mime.toLowerCase()!==type.mime)throw Error('File extension, signature and media type must agree');
 if(kind==='pdf'){
  const text=b.toString('latin1').replace(/#([a-f\d]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
  if(!/^%PDF-1\.[0-7]/.test(text)||!text.trimEnd().endsWith('%%EOF')||/\/(?:JavaScript|JS|OpenAction|AA|Launch|EmbeddedFile|RichMedia|Encrypt)\b/i.test(text))throw Error('Encrypted, active or unsupported PDF document');
 }else if(kind==='jpeg'){
  if(b.length<16||b[b.length-2]!==0xff||b[b.length-1]!==0xd9)throw Error('Incomplete JPEG document');
 }else{
  if(b.length<45||b.toString('ascii',12,16)!=='IHDR'||b.toString('ascii',b.length-8,b.length-4)!=='IEND')throw Error('Incomplete PNG document');
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20);if(!w||!h||w*h>40_000_000)throw Error('Image dimensions exceed limits');
 }
 // Structural checks are not malware detection. Unscanned use requires explicit company risk acceptance.
 return {bytes:b,sha256:sha256(b),mime:type.mime,extension:type.extension};
}
export function documentKey(env:Record<string,string|undefined>){
 const value=env.BROKER_KYC_ENCRYPTION_KEY;
 if(!value||!/^[A-Za-z0-9+/]{43}=$/.test(value))throw Error('A dedicated 256-bit document encryption key is required');
 const key=Buffer.from(value,'base64');if(key.length!==32||key.toString('base64')!==value)throw Error('Invalid document encryption key');return key;
}
export function documentAAD(broker:string,document:string,kind:string){return Buffer.from(`omana-broker-kyc:v1:${broker}:${document}:${kind}`)}
export function encryptDocument(bytes:Buffer,key:Buffer,aad:Buffer){const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);cipher.setAAD(aad);const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);return {encrypted,nonce,tag:cipher.getAuthTag(),encryptionVersion:1};}
export function decryptDocument(sealed:{encrypted:Buffer;nonce:Buffer;tag:Buffer},key:Buffer,aad:Buffer){const cipher=createDecipheriv('aes-256-gcm',key,sealed.nonce);cipher.setAAD(aad);cipher.setAuthTag(sealed.tag);return Buffer.concat([cipher.update(sealed.encrypted),cipher.final()]);}
export type ScanReceipt={verdict:'clean'|'infected'|'failed';sha256:string;engine:string;scannedAt:string;signaturesUpdatedAt:string};
export function trustedScan(receipt:ScanReceipt,hash:string,now=Date.now()){
 const scanned=Date.parse(receipt.scannedAt),signatures=Date.parse(receipt.signaturesUpdatedAt);
 return receipt.sha256===hash&&/^[a-f\d]{64}$/.test(hash)&&receipt.engine.length>0&&receipt.engine.length<120&&
  Number.isFinite(scanned)&&scanned<=now+60_000&&scanned>=now-10*60_000&&Number.isFinite(signatures)&&signatures<=now+60_000&&signatures>=now-48*3600_000;
}
