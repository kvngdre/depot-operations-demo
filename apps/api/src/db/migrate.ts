import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';

/** Migrations grant permissions to this role by name. */
const APP_ROLE = 'depot_app';

/** Creates or updates the API's restricted login role, then applies pending migrations. */
export async function runMigrations(ownerUrl: string, appUrl: string): Promise<void> {
  const app = new URL(appUrl);
  if (app.username !== APP_ROLE) {
    throw new Error(`DATABASE_URL must sign in as ${APP_ROLE}, the restricted API role`);
  }

  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    // Role statements cannot take query parameters, so the password is escaped by the driver.
    const password = client.escapeLiteral(decodeURIComponent(app.password));
    const existing = await client.query('select 1 from pg_roles where rolname = $1', [APP_ROLE]);
    const verb = existing.rowCount ? 'ALTER' : 'CREATE';
    await client.query(`${verb} ROLE ${APP_ROLE} LOGIN PASSWORD ${password}`);

    await migrate(drizzle(client), { migrationsFolder: join(__dirname, 'migrations') });
  } finally {
    await client.end();
  }
}
