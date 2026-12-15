import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { env } from './env';

// Reuse one pool per server instance (and across hot reloads in development).
// Serverless instances each get their own pool, so keep it small and use the
// provider's pooled connection string (e.g. Neon's "-pooler" host) in production.
const globalForDb = globalThis as unknown as { pgPool?: Pool };

function getPool(): Pool {
  if (!globalForDb.pgPool) {
    globalForDb.pgPool = new Pool({
      connectionString: env.databaseUrl,
      max: process.env.VERCEL ? 3 : 10,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
    globalForDb.pgPool.on('error', (err) => console.error('[db] idle client error', err));
  }
  return globalForDb.pgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) {
  const res = await getPool().query<T>(text, params);
  return res.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/**
 * Run several statements atomically. A transaction is bound to ONE connection, so we
 * check out a dedicated client instead of using pool.query() (which may switch connections).
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** pgvector accepts the text form "[0.1,0.2,...]". */
export const toVector = (values: number[]) => `[${values.join(',')}]`;

export async function closePool() {
  await globalForDb.pgPool?.end();
  globalForDb.pgPool = undefined;
}
