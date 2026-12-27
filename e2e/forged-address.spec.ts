import { expect, test } from '@playwright/test';

/** The API allows 30 sign-ins for each address in 15 minutes. */
const LIMIT = 30;

/**
 * Run this against the deployed site, through its real proxy:
 * E2E_BASE_URL=https://depot.example.com pnpm --filter e2e forged-address
 *
 * The address it runs from cannot sign in for 15 minutes afterwards.
 */
test('forging an address does not get around the sign-in limit', async ({ browser }) => {
  let signedIn = 0;
  let refused = false;
  for (let i = 0; i <= LIMIT && !refused; i++) {
    const forged = `203.0.113.${i + 1}`;
    const context = await browser.newContext({
      extraHTTPHeaders: {
        'X-Forwarded-For': forged,
        'X-Real-IP': forged,
        Forwarded: `for=${forged}`,
      },
    });
    const page = await context.newPage();
    await page.goto('/login');
    await page.getByRole('button', { name: /^Customer/ }).click();
    const welcome = page.getByRole('heading', { name: /^Welcome/ });
    const tooMany = page.getByText('Too many sign-in attempts');
    await expect(welcome.or(tooMany)).toBeVisible();
    refused = await tooMany.isVisible();
    if (!refused) signedIn++;
    await context.close();
  }
  console.log(`${signedIn} sign-ins accepted, then ${refused ? 'refused' : 'still accepted'}.`);
  expect(refused).toBe(true);
});
