import { expect, type Page, test } from '@playwright/test';
import { button, PHONE, said, signIn } from './support';

/** Places an order in a second tab, and returns the order's path. */
async function placeOrder(customer: Page): Promise<string> {
  const page = await customer.context().newPage();
  await page.goto('/orders/new');
  await page.getByLabel('Product').selectOption({ index: 1 });
  await page.getByLabel('Volume in litres').fill('20000');
  await button(page, 'Place order').click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  const path = new URL(page.url()).pathname;
  await page.close();
  return path;
}

const isLive = (page: Page) => expect(page.getByText('Live', { exact: true })).toBeVisible();

/** Lets a test prove that the page changed without being loaded again. */
const mark = (page: Page) => page.evaluate(() => void Object.assign(window, { marked: true }));
const notReloaded = async (page: Page) =>
  expect(await page.evaluate(() => 'marked' in window)).toBe(true);

async function confirmPayment(finance: Page, order: string) {
  await finance.goto(order);
  await button(finance, 'Confirm payment').click();
  await said(finance, 'Payment confirmed.');
}

test('a customer’s phone follows an order by itself', async ({ browser }) => {
  const customer = await signIn(browser, 'Customer', PHONE);
  const order = await placeOrder(customer);
  await customer.goto(order);
  await isLive(customer);
  await customer.waitForLoadState('networkidle');
  await mark(customer);

  await confirmPayment(await signIn(browser, 'Finance'), order);
  await expect(
    customer.getByRole('listitem').filter({ hasText: 'Payment confirmed' }),
  ).toBeVisible();

  const operations = await signIn(browser, 'Operations');
  await operations.goto(order);
  await button(operations, 'Approve order').click();
  await expect(customer.getByRole('listitem').filter({ hasText: 'approved' })).toBeVisible();
  await notReloaded(customer);
});

test('a page that updates keeps what was typed into it', async ({ browser }) => {
  const customer = await signIn(browser, 'Customer');
  const order = await placeOrder(customer);
  const finance = await signIn(browser, 'Finance');
  await confirmPayment(finance, order);
  const operations = await signIn(browser, 'Operations');
  await operations.goto(order);
  await button(operations, 'Approve order').click();
  await operations.getByLabel(/^Start time/).fill('09:15');
  await operations.getByLabel('Bay').selectOption('Bay 3');
  await isLive(operations);
  await operations.waitForLoadState('networkidle');

  const updated = operations.waitForResponse(
    (response) =>
      response.url().includes(order) &&
      response.request().headers().rsc === '1' &&
      !response.request().headers()['next-router-prefetch'],
  );
  await placeOrder(customer);
  await (await updated).finished();
  await operations.waitForTimeout(500);
  await expect(operations.getByLabel(/^Start time/)).toHaveValue('09:15');
  await expect(operations.getByLabel('Bay').locator('option:checked')).toHaveText(/Bay 3/);
});

test('a page that lost its connection says so, and then catches up', async ({ browser }) => {
  const customer = await signIn(browser, 'Customer');
  const order = await placeOrder(customer);
  let online = true;
  let drop = () => {};
  await customer.routeWebSocket('**/live', (socket) => {
    if (!online) return void socket.close();
    socket.connectToServer();
    drop = () => void socket.close();
  });
  await customer.goto(order);
  await isLive(customer);
  await customer.waitForLoadState('networkidle');
  await mark(customer);

  online = false;
  drop();
  await expect(customer.getByText('Reconnecting')).toBeVisible();
  await confirmPayment(await signIn(browser, 'Finance'), order);
  const paid = customer.getByRole('listitem').filter({ hasText: 'Payment confirmed' });
  await expect(paid).toHaveCount(0);

  online = true;
  await isLive(customer);
  await expect(paid).toBeVisible();
  await notReloaded(customer);
});
