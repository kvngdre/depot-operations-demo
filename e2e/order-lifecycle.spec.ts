import { type Browser, expect, type Page, test } from '@playwright/test';

const PHONE = { width: 390, height: 844 };
const LITRES = '20000';

async function signIn(browser: Browser, name: string, viewport?: typeof PHONE): Promise<Page> {
  // A far-away time zone, because times must be shown in Lagos wherever the visitor is.
  const context = await browser.newContext({ viewport, timezoneId: 'Pacific/Auckland' });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('heading', { name: /^Welcome/ })).toBeVisible();
  return page;
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const said = (page: Page, text: string | RegExp) =>
  expect(page.locator('main').getByText(text)).toBeVisible();

test('an order goes from a customer’s phone to dispatch', async ({ browser }) => {
  const customer = await signIn(browser, 'Customer', PHONE);
  const finance = await signIn(browser, 'Finance');
  const operations = await signIn(browser, 'Operations');

  // The customer places an order. A fast double click must still make only one.
  await customer.goto('/orders');
  const newest = customer.getByRole('link', { name: /^ORD-/ });
  const previous = (await newest.first().textContent())!;
  await customer.getByRole('link', { name: 'Place an order' }).click();
  await customer.getByLabel('Product').selectOption({ label: 'Automotive Gas Oil (diesel)' });
  await customer.getByLabel('Volume in litres').fill(LITRES);
  await button(customer, 'Place order').dblclick();
  const heading = customer.getByRole('heading', { name: /^ORD-\d+$/ });
  await expect(heading).toBeVisible();
  const reference = (await heading.textContent())!;
  const orderPath = new URL(customer.url()).pathname;
  await customer.goto('/orders');
  await expect(newest.nth(0)).toHaveText(reference);
  await expect(newest.nth(1)).toHaveText(previous);
  await customer.goto(orderPath);
  await expect(button(customer, 'Confirm payment')).toHaveCount(0);

  // Finance confirms the payment, with the same order already open in a second tab.
  await finance.goto(orderPath);
  const staleTab = await finance.context().newPage();
  await staleTab.goto(orderPath);
  await button(finance, 'Confirm payment').click();
  await said(finance, 'Payment confirmed.');
  await expect(button(finance, 'Confirm payment')).toHaveCount(0);

  // The old tab is refused in plain words, and then shows the order as it is now.
  await button(staleTab, 'Confirm payment').click();
  await said(staleTab, /Not done\. This order is paid but not yet approved/);
  await expect(button(staleTab, 'Confirm payment')).toHaveCount(0);
  await expect(
    staleTab.getByRole('listitem').filter({ hasText: 'Payment confirmed' }),
  ).toBeVisible();

  // Operations approves the order and books a truck. The demo data leaves Bay 3 free for loading.
  await operations.goto(orderPath);
  await button(operations, 'Approve order').click();
  await said(operations, 'Order approved.');
  // Each order gets its own day, so the test can be repeated without resetting the data.
  const day = new Date(Date.now() + (30 + (Number(reference.slice(4)) % 300)) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await operations.getByLabel('Date (Lagos)').fill(day);
  await said(operations, /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} \d{4}$/);
  await operations.getByLabel(/^Start time/).fill('09:00');
  await operations.getByLabel('Bay').selectOption('Bay 3');
  await operations.getByLabel(/^Truck/).selectOption({ index: 1 });
  await operations.getByLabel(/^Tank/).selectOption({ index: 1 });
  await button(operations, 'Book truck').click();
  await said(operations, 'Truck booked.');
  await said(operations, /09:00 to 10:00/);

  // The truck is on the schedule, under its bay and at its Lagos time.
  await operations.goto(`/schedule?day=${day}`);
  await said(operations, 'All times are Africa/Lagos.');
  const card = operations.getByRole('region', { name: 'Bay 3' }).getByRole('article');
  await expect(card.filter({ hasText: reference })).toContainText('09:00 to 10:00');
  await card.getByRole('link', { name: reference }).click();

  await button(operations, 'Record arrival').click();
  await said(operations, 'Arrival recorded.');
  await button(operations, 'Start loading').click();
  await said(operations, /^Loading started\./);

  // The wrong volume is refused, and what was typed is kept.
  const volume = operations.getByLabel('Loaded volume in litres');
  await volume.fill('19999');
  await button(operations, 'Record load').click();
  await said(operations, /Not done\. The loaded volume must equal the ordered 20,000 litres\./);
  await expect(volume).toHaveValue('19999');
  await volume.fill(LITRES);
  await button(operations, 'Record load').click();
  await said(operations, /^Load recorded\./);
  await button(operations, 'Dispatch truck').click();
  await said(operations, 'Fulfilled');

  // The customer sees the result, but nothing about the tank.
  await customer.reload();
  await said(customer, 'Fulfilled');
  await said(customer, 'Truck left the depot');
  await expect(customer.locator('main')).not.toContainText(/TK-|available/);

  // The load is in the audit log.
  const admin = await signIn(browser, 'Admin');
  await admin.goto('/audit?action=stock.moved');
  await expect(admin.getByRole('listitem').filter({ hasText: reference })).toContainText('-20,000');
});
