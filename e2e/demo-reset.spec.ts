import { expect, type Page, test } from '@playwright/test';
import { execSync } from 'node:child_process';
import { button, PHONE, said, signIn, withoutLive } from './support';

/** Deletes everything in the system it runs against, so it needs to be told how. */
const COMMAND =
  process.env.E2E_RESET_COMMAND ??
  'docker compose run --rm --no-deps seed node dist/db/seed/seed.cli.js';

async function placeOrder(customer: Page): Promise<string> {
  await customer.goto('/orders/new');
  await customer.getByLabel(/^Product/).selectOption({ index: 1 });
  await customer.getByLabel(/^Volume/).fill('20000');
  await button(customer, 'Place order').click();
  await customer.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  return customer.url();
}

test('people who are signed in can carry on after a reset', async ({ browser }) => {
  const customer = await signIn(browser, 'Customer', PHONE);
  const finance = await signIn(browser, 'Finance');
  const admin = await signIn(browser, 'Admin');
  const order = await placeOrder(customer);
  await withoutLive(finance);
  await finance.goto(order);
  await expect(button(finance, 'Confirm payment')).toBeVisible();

  execSync(COMMAND, { cwd: '..', stdio: 'inherit' });

  // The customer's page finds out by itself. The old order is gone.
  await said(customer, /a reset of the demo data removed it/);

  // Finance has no live connection, presses a button on an order that is gone, and is told so in plain words.
  await button(finance, 'Confirm payment').click();
  await expect(
    finance.getByText(/could not be found|a reset of the demo data removed it/),
  ).toBeVisible();

  // The customer is still signed in, and a new order works.
  await customer.getByRole('link', { name: 'Go to home' }).click();
  await expect(customer.getByRole('heading', { name: /^Welcome/ })).toBeVisible();
  await placeOrder(customer);

  // Admin is still signed in, and sees the fresh data's one open variance.
  await admin.reload();
  await expect(admin.getByRole('heading', { name: 'Open variances (1)' })).toBeVisible();

  // Signing in again works too.
  await signIn(browser, 'Operations');
});

test('the next reset is shown, and an open page updates itself after it', async ({ browser }) => {
  const customer = await signIn(browser, 'Customer');
  // The notice arrives after the rest of the page, in a hidden element, and is then moved into
  // place. So wait for the whole page before looking, and expect only the visible one.
  const sent = customer.getByText(/Next data reset: \d\d:00 Lagos time/);
  const notice = sent.filter({ visible: true });
  await customer.goto('/');
  const scheduled = (await sent.count()) > 0;
  test.skip(!scheduled && !process.env.CI, 'Resets are not scheduled on this system');

  // Only the browser's clock moves. The page must then ask the server again by itself.
  await customer.clock.install();
  // Even with no live connection, which would hide a broken timer by updating the page itself.
  await withoutLive(customer);
  await customer.goto('/orders');
  await expect(notice).toBeVisible();
  // Next.js also fetches pages in advance, for the links on screen. Those do not count.
  const asked = customer.waitForRequest((request) => {
    const headers = request.headers();
    return headers.rsc === '1' && !headers['next-router-prefetch'];
  });
  await customer.clock.fastForward('06:01:00');
  await asked;
  await expect(notice).toBeVisible();
});
