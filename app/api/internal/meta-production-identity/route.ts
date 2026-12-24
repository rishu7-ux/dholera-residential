import { MongoClient } from 'mongodb';
import { createMetaProductionIdentityHandler } from '@/lib/crm/meta-production-identity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = createMetaProductionIdentityHandler(process.env, async uri => {
  // A separate client avoids model initialization and performs only a ping.
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    if (db.databaseName !== 'test') return false;
    const result = await db.command({ ping: 1 });
    return result.ok === 1;
  } finally {
    await client.close();
  }
});
