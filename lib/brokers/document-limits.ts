/** Browser-safe shared limits. Uploads use raw binary bodies, never base64 or multipart. */
export const maxDocumentBytes=4*1024*1024;
export const documentLimitLabel='4 MiB';
export const conservativeVercelBodyBudget=4_500_000;
export const documentOverheadReserve=16*1024;
export const acceptedDocumentTypes='application/pdf,image/jpeg,image/png';
export function documentSizeAllowed(size:number){return Number.isSafeInteger(size)&&size>0&&size<=maxDocumentBytes}
