'use client';
import Link from 'next/link';
import { useAuth } from '@payloadcms/ui';

export default function MetaFormsNavLink() {
  const { user } = useAuth<{ role?: string | null; active?: boolean | null }>();
  if (!user || user.active === false || (user.role && user.role !== 'super-admin')) return null;
  return <Link href="/admin/meta-forms" style={{ display: 'block', margin: '0 12px 12px', padding: '10px 12px',
    borderRadius: 8, background: '#fff7f0', color: '#9f3a00', fontWeight: 650, textDecoration: 'none' }}>
    Meta Forms Review
  </Link>;
}
