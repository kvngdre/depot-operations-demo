import { defineConfig } from '@playwright/test';

/** Runs against a system that is already started, normally by `docker compose up`. */
export default defineConfig({
  testDir: '.',
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    screenshot: 'only-on-failure',
    // Only needed where the matching browser is not installed by Playwright itself.
    launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH },
  },
});
