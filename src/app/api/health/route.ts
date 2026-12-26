import { sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { hasClerkServerConfig } from '@/lib/clerk-config';

export async function GET() {
  await connection();

  const databaseConfigured = isDatabaseConfigured();
  const clerkConfigured = hasClerkServerConfig();
  let databaseConnected = false;

  if (databaseConfigured) {
    try {
      const db = getDb();
      await db.execute(sql`select 1`);
      databaseConnected = true;
    } catch (error) {
      console.error('Healthcheck database probe failed:', error);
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
    },
    { status: databaseConfigured && !databaseConnected ? 503 : 200 },
  );
}
