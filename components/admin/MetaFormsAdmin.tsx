import type { AdminViewServerProps } from 'payload';
import { isSuperAdmin } from '../../lib/crm/access';
import MetaFormsClient from './MetaFormsClient';

export default async function MetaFormsAdmin({ initPageResult }: AdminViewServerProps) {
  const { payload, user } = initPageResult.req;
  if (!user || user.active === false || !isSuperAdmin(user as { role?: 'super-admin' | 'team-leader' | 'salesperson' }))
    return <p>Super Admin access required.</p>;
  const result = await payload.find({ collection: 'crm-offices', where: { active: { equals: true } },
    limit: 100, depth: 0, req: initPageResult.req, overrideAccess: false });
  return <MetaFormsClient offices={result.docs.map(office => ({ id: String(office.id), name: office.name || office.code || 'Office' }))} />;
}
