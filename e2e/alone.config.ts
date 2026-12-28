import { defineConfig } from '@playwright/test';
import base, { ALONE } from './playwright.config';

/** For the tests that must not run beside others. Name the one to run. */
export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: ALONE,
  timeout: 180_000,
});
