import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import { createMetaRuntimeIdentityHandler } from '@/lib/crm/meta-runtime-identity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = createMetaRuntimeIdentityHandler(process.env, async () => {
  await connectDB();
  const db = mongoose.connection.db;
  if (!db) throw new Error('Database unavailable');
  return db;
});
