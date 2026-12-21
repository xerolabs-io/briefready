import { Pool } from '@neondatabase/serverless';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import * as schema from './schema';

export type DbClient = NeonDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __briefreadyPool?: Pool;
  __briefreadyDb?: DbClient;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getDb(): DbClient {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL is not set. Add your Neon connection string to .env.',
    );
  }

  if (!globalForDb.__briefreadyDb) {
    const pool =
      globalForDb.__briefreadyPool ??
      new Pool({
        connectionString,
        max: 10,
        idleTimeoutMillis: 30_000,
      });

    globalForDb.__briefreadyPool = pool;
    globalForDb.__briefreadyDb = drizzle(pool, { schema });
  }

  return globalForDb.__briefreadyDb;
}
