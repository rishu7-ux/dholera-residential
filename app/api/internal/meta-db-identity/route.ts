import {createMetaStagedDatabaseCheck} from '../../../../lib/crm/meta-staged-db-identity';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const POST=createMetaStagedDatabaseCheck(process.env);
