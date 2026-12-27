import { neon, Pool } from '@neondatabase/serverless';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import {
  drizzle as drizzleHttp,
  type NeonHttpDatabase,
} from 'drizzle-orm/neon-http';
import * as schema from './schema';

export type DbClient = NeonDatabase<typeof schema>;
export type ReadDbClient = NeonHttpDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __briefreadyPool?: Pool;
  __briefreadyDb?: DbClient;
  __briefreadyHttpDb?: ReadDbClient;
};

function getConnectionString(preferPooled = false): string {
  const connectionString = preferPooled
    ? process.env.DATABASE_URL_POOLED?.trim() || process.env.DATABASE_URL?.trim()
    : process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL is not set. Add your Neon connection string to .env.',
    );
  }
  return connectionString;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL?.trim() || process.env.DATABASE_URL_POOLED?.trim(),
  );
}

/**
 * HTTP-backed Drizzle client for non-transactional Server Component reads.
 * Avoids WebSocket `Pool` connection drops under parallel SSR `Promise.all`.
 */
export function getReadDb(): ReadDbClient {
  if (!globalForDb.__briefreadyHttpDb) {
    const sqlClient = neon(getConnectionString(true));
    globalForDb.__briefreadyHttpDb = drizzleHttp(sqlClient, { schema });
  }
  return globalForDb.__briefreadyHttpDb;
}

export function getDb(): DbClient {
  if (!globalForDb.__briefreadyDb) {
    const pool =
      globalForDb.__briefreadyPool ??
      new Pool({
        connectionString: getConnectionString(true),
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      });

    if (!globalForDb.__briefreadyPool) {
      pool.on('error', (err: unknown) => {
        console.error(
          'PostgreSQL pool idle client error:',
          err instanceof Error ? err.message : 'Connection error',
        );
      });
    }

    globalForDb.__briefreadyPool = pool;
    globalForDb.__briefreadyDb = drizzle(pool, { schema });
  }

  return globalForDb.__briefreadyDb;
}

/**
 * Strips non-serializable WebSocket/DOM Event causes (e.g. `ErrorEvent` from
 * `@neondatabase/serverless`) so Next.js Server Component error serialization
 * never throws "Only plain objects can be passed to Client Components".
 */
export function toSerializableDatabaseError(error: unknown): Error {
  const errObj = error instanceof Error ? error : new Error(String(error));
  const cause = (errObj as { cause?: unknown }).cause;
  const isConnectionEvent =
    cause !== undefined &&
    cause !== null &&
    typeof cause === 'object' &&
    !(cause instanceof Error) &&
    Object.getPrototypeOf(cause) !== Object.prototype;

  if (
    isConnectionEvent ||
    /\b(ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN)\b|fetch failed/i.test(
      errObj.message,
    )
  ) {
    return new Error(
      'Unable to reach PostgreSQL database. Check your network/DNS connection (e.g. Neon host resolution) or DATABASE_URL.',
    );
  }
  const causeMsg =
    cause instanceof Error && cause.message ? ` (${cause.message})` : '';
  return new Error(`${errObj.message}${causeMsg}`);
}
