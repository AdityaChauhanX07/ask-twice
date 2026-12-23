import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export function connect(connectionString: string, onError: (error: Error) => void) {
  const pool = new pg.Pool({ connectionString });
  // Idle connections drop when Postgres restarts. Unhandled, that takes the process down.
  pool.on('error', onError);
  return { db: drizzle(pool, { schema, casing: 'snake_case' }), close: () => pool.end() };
}
