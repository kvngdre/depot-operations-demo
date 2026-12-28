import { defineConfig } from '@playwright/test';

/** These disturb everything else, so each has its own command. */
export const ALONE = ['forged-address.spec.ts', 'demo-reset.spec.ts'];

/** Runs against a system that is already started, normally by `docker compose up`. */
export default defineConfig({
  testDir: '.',
  testIgnore: ALONE,
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    // Only for a trial run on localhost, where Caddy signs its own certificate.
    ignoreHTTPSErrors: process.env.E2E_LOCAL_CERTIFICATE === 'true',
    screenshot: 'only-on-failure',
    // Only needed where the matching browser is not installed by Playwright itself.
    launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH },
  },
});
