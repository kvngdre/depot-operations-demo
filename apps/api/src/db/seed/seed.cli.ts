import 'reflect-metadata';
import { loadEnv, SeedEnv } from '../../config/env';
import { createDatabase } from '../client';
import { hasData, resetDemoData } from './seed';

async function main(): Promise<void> {
  const env = loadEnv(SeedEnv);
  const { db, pool } = createDatabase(env.MIGRATION_DATABASE_URL);
  try {
    if (process.argv.includes('--if-empty') && (await hasData(db))) {
      console.log('Data already present, so the demo data was not loaded.');
      return;
    }
    await resetDemoData(db, env.DEMO_PASSWORD);
    console.log('Demo data loaded.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
