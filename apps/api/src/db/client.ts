import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

/** An open transaction. A plain `Database` is not assignable to this, so the compiler can insist on one. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export function createDatabase(connectionString: string): { db: Database; pool: Pool } {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5_000 });
  // Without a listener, an error on an idle connection would crash the process.
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message));
  return { db: drizzle(pool, { schema, casing: 'snake_case' }), pool };
}
