import { sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { hasClerkServerConfig } from '@/lib/clerk-config';

export async function GET() {
  await connection();

  const databaseConfigured = isDatabaseConfigured();
  const clerkConfigured = hasClerkServerConfig();
  let databaseConnected = false;
  let databaseError: string | null = null;

  if (databaseConfigured) {
    try {
      const db = getDb();
      await db.execute(sql`select 1`);
      databaseConnected = true;
    } catch (error) {
      databaseError =
        error instanceof Error ? error.message : 'Failed to connect to database';
    }
  }

  const ok = databaseConfigured ? databaseConnected : true;

  return Response.json(
    {
      status: ok ? 'ok' : 'degraded',
      config: {
        databaseConfigured,
        databaseConnected,
        clerkConfigured,
      },
      ...(databaseError ? { databaseError } : {}),
    },
    { status: databaseConfigured && !databaseConnected ? 503 : 200 },
  );
}
