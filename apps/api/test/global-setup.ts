import { Client } from 'pg';
import { runMigrations } from '../src/db/migrate';
import { TEST_APP_URL, TEST_OWNER_URL } from './database-urls';

/** Rebuilds the test database, so every run also proves the migrations work from empty. */
export default async function globalSetup(): Promise<void> {
  const admin = new URL(TEST_OWNER_URL);
  const name = admin.pathname.slice(1);
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to drop "${name}": the test database name must end in _test`);
  }
  admin.pathname = '/postgres';

  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    await client.query(`drop database if exists ${client.escapeIdentifier(name)} with (force)`);
    await client.query(`create database ${client.escapeIdentifier(name)}`);
  } finally {
    await client.end();
  }
  await runMigrations(TEST_OWNER_URL, TEST_APP_URL);
}
