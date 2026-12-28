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

/** A page also loads its data once, up to a second after connecting. That must not pass for news. */
async function settled(page: Page) {
  await isLive(page);
  await page.waitForTimeout(1_500);
  await page.waitForLoadState('networkidle');
}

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
  await settled(customer);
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
  const tank = operations.getByLabel(/^Tank/);
  await operations.getByLabel(/^Start time/).fill('09:15');
  await operations.getByLabel('Bay').selectOption('Bay 3');
  await tank.selectOption({ index: 1 });
  await settled(operations);
  const chosen = tank.locator('option:checked');
  const before = (await chosen.textContent())!;

  // A delivery into that tank is recorded elsewhere, which changes the litres shown in the form.
  const elsewhere = await operations.context().newPage();
  await elsewhere.goto('/stock/receipt');
  await elsewhere
    .getByLabel('Tank')
    .selectOption({ label: `${before.slice(0, before.indexOf(','))}, AGO` });
  await elsewhere.getByLabel('Volume received, in litres').fill('1000');
  await elsewhere.getByLabel('Delivery note number').fill('GRN-LIVE');
  const lagos = new Date(Date.now() + 3_600_000).toISOString();
  await elsewhere.getByLabel('Date').fill(lagos.slice(0, 10));
  await elsewhere.getByLabel('Time').fill(lagos.slice(11, 16));
  await button(elsewhere, 'Save receipt').click();
  await expect(button(elsewhere, 'Record another')).toBeVisible();

  await expect(chosen).not.toHaveText(before);
  await expect(chosen).toContainText(before.slice(0, before.indexOf(',')));
  await expect(operations.getByLabel(/^Start time/)).toHaveValue('09:15');
  await expect(operations.getByLabel('Bay').locator('option:checked')).toHaveText('Bay 3');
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
  await settled(customer);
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
