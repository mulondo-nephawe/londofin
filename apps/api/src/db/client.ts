import { Pool } from 'pg';
import { logger } from '../lib/logger';

const rawConnStr =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_URL_NON_POOLING ||
  '';
const isLocalDb = rawConnStr.includes('localhost') || rawConnStr.includes('127.0.0.1');
// Strip sslmode param so pg respects explicit ssl: { rejectUnauthorized: false } for Supabase pooler
const connStr = isLocalDb
  ? rawConnStr
  : rawConnStr.replace(/([?&])sslmode=[^&]*(&?)/i, (_m, p1, p2) => (p1 === '?' && p2 ? '?' : p2 ? p1 : ''));

export const db = new Pool({
  connectionString: connStr,
  ssl: isLocalDb ? false : { rejectUnauthorized: false },
  min: Number(process.env.DATABASE_POOL_MIN) || (process.env.VERCEL ? 0 : 2),
  max: Number(process.env.DATABASE_POOL_MAX) || (process.env.VERCEL ? 5 : 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

db.on('error', (err) => {
  logger.error('Unexpected DB pool error', err);
});

// Helper: run a query and return typed rows
export async function query<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const start = Date.now();
  try {
    const result = await db.query(text, params);
    const duration = Date.now() - start;
    if (duration > 1000) logger.warn(`Slow query (${duration}ms): ${text.substring(0, 80)}`);
    return result.rows as T[];
  } catch (err) {
    logger.error(`DB query error: ${text.substring(0, 80)}`, err);
    throw err;
  }
}

// Helper: run query and return single row
export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

// Helper: run inside a transaction
export async function withTransaction<T>(
  fn: (client: Pool['connect'] extends () => Promise<infer C> ? C : never) => Promise<T>
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client as never);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
