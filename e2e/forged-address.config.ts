import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** Kept apart from the other tests, because it uses up the sign-in limit for its address. */
export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: 'forged-address.spec.ts',
  timeout: 180_000,
});
