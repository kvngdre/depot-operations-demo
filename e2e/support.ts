import { type Browser, expect, type Page } from '@playwright/test';

export const PHONE = { width: 390, height: 844 };

export async function signIn(
  browser: Browser,
  name: string,
  viewport?: typeof PHONE,
): Promise<Page> {
  // A far-away time zone, because times must be shown in Lagos wherever the visitor is.
  const context = await browser.newContext({ viewport, timezoneId: 'Pacific/Auckland' });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('heading', { name: /^Welcome/ })).toBeVisible();
  return page;
}

/** Keeps a page as it was loaded, as if its connection for live updates were down. */
export const withoutLive = (page: Page) =>
  page.routeWebSocket('**/live', (socket) => void socket.close());

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const said = (page: Page, text: string | RegExp) =>
  expect(page.locator('main').getByText(text)).toBeVisible();
