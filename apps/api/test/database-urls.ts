// A separate database, so running the tests never touches local demo data.
export const TEST_OWNER_URL =
  process.env.TEST_OWNER_URL ??
  'postgres://depot_owner:depot_owner_local@localhost:5432/depot_test';
export const TEST_APP_URL =
  process.env.TEST_APP_URL ?? 'postgres://depot_app:depot_app_local@localhost:5432/depot_test';
