import mongoose from "mongoose";

import { resolveNoidaStagingMongoUri } from "@/lib/noida-staging-runtime";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  if (
    process.env.OMANA_POPUP_TEST_MODE !== "1" ||
    process.env.VERCEL !== "1" ||
    process.env.VERCEL_ENV !== "preview"
  ) {
    return Response.json({ success: false }, { status: 404, headers });
  }

  let connection: mongoose.Connection | undefined;
  try {
    const uri = resolveNoidaStagingMongoUri(process.env);
    if (!uri) throw new Error("TEST target is missing");
    connection = await mongoose.createConnection(uri, {
      autoIndex: false,
      serverSelectionTimeoutMS: 15_000,
    }).asPromise();
    const db = connection.db;
    if (!db) throw new Error("TEST database handle is unavailable");
    const ping = await db.admin().command({ ping: 1 });
    const collections = await db.listCollections({}, { nameOnly: true }).toArray();

    return Response.json({
      success: ping.ok === 1,
      hostname: new URL(uri).hostname,
      database: db.databaseName,
      tls: connection.getClient().options.tls === true,
      collectionCount: collections.length,
    }, { status: ping.ok === 1 ? 200 : 503, headers });
  } catch (error) {
    const failure = error as Error & {
      code?: string | number;
      reason?: { servers?: Map<string, { error?: { name?: string; code?: string | number } }> };
    };
    const serverErrors = [...(failure.reason?.servers?.values() ?? [])]
      .map((server) => ({ name: server.error?.name ?? "unknown", code: String(server.error?.code ?? "") }));
    return Response.json({
      success: false,
      errorName: failure.name ?? "unknown",
      errorCode: String(failure.code ?? ""),
      serverErrors,
    }, { status: 503, headers });
  } finally {
    await connection?.close().catch(() => undefined);
  }
}
