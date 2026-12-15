import {createMetaHmacChallenge} from '../../../../lib/crm/meta-hmac-challenge';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const POST=createMetaHmacChallenge(process.env);
