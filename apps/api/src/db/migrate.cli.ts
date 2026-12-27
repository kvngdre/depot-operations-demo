import 'reflect-metadata';
import { loadEnv, MigrationEnv } from '../config/env';
import { runMigrations } from './migrate';

async function main(): Promise<void> {
  const env = loadEnv(MigrationEnv);
  await runMigrations(env.MIGRATION_DATABASE_URL, env.DATABASE_URL);
  console.log('Migrations applied.');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
