import { expect, test } from '@playwright/test';
import { button, PHONE, said, signIn } from './support';

/** The demo data has no truck loading from this tank, and it allows 2,000 litres either way. */
const TANK = 'TK-01';

test('a dip finds a shortage, and only Admin can close it', async ({ browser }) => {
  const operations = await signIn(browser, 'Operations', PHONE);
  const admin = await signIn(browser, 'Admin');

  // Read what the records say now, so the test can be repeated without resetting the data.
  await button(operations, 'Menu').click();
  await operations.getByRole('link', { name: 'Stock', exact: true }).click();
  const card = operations.getByRole('listitem').filter({
    has: operations.getByRole('heading', { name: new RegExp(`^${TANK}`) }),
  });
  const onRecord = await card.getByText(/on record$/).textContent();
  const expected = Number(/: ([\d,]+) of/.exec(onRecord!)![1]!.replaceAll(',', ''));
  const litres = (value: number) => value.toLocaleString('en-GB');

  // Operations measures 3,400 litres less than that.
  await operations.goto('/reconciliation/dip');
  await operations.getByLabel('Tank').selectOption({ label: `${TANK}, PMS` });
  await operations.getByLabel('Measured volume, in litres').fill(String(expected - 3_400));
  await button(operations, 'Save dip').click();
  await said(operations, 'The dip found 3,400 litres less than the records say.');
  const sum = operations.getByRole('table');
  await expect(sum.getByRole('row', { name: /^Expected stock/ })).toContainText(litres(expected));
  await expect(sum.getByRole('row', { name: /^Measured/ })).toContainText(litres(expected - 3_400));
  await expect(sum.getByRole('row', { name: /^Variance/ })).toContainText('−3,400 litres');
  await expect(sum.getByRole('row', { name: /^Variance/ })).toContainText('Shortage');
  await said(operations, /so Admin must approve it and write down the reason/);
  await expect(button(operations, 'Close variance')).toHaveCount(0);
  const period = new URL(operations.url()).pathname;

  // Admin sees it on the dashboard, and opens it from there.
  await admin.goto('/');
  await admin.getByRole('link', { name: `Review and close for ${TANK}` }).click();
  await expect(admin).toHaveURL(new RegExp(`${period}$`));

  // A spill from before the dip is refused, with the reason.
  const other = await admin.context().newPage();
  await other.goto('/stock/adjustment');
  await other.getByLabel('Tank').selectOption({ label: `${TANK}, PMS` });
  await other.getByLabel('Volume in litres').fill('3400');
  await other.getByLabel('Reason').fill('Spill at bay 2');
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  await other.getByLabel('Date').fill(yesterday);
  await other.getByLabel('Time').fill('09:00');
  await button(other, 'Save adjustment').click();
  await said(other, /The dip already measured it, so recording it here would count it twice/);

  // Admin closes the variance with a reason, and stock then matches the dip.
  await admin.getByLabel('Why is there a difference?').fill('Spill at bay 2');
  await button(admin, 'Close variance').click();
  await said(admin, 'Variance closed. Stock now matches the dip.');
  await expect(button(admin, 'Close variance')).toHaveCount(0);
  await admin.goto('/stock');
  await expect(
    admin
      .getByRole('listitem')
      .filter({ hasText: `${TANK}: Correction to match a dip` })
      .first(),
  ).toContainText('−3,400 litres');

  // Finance can read it, but has nothing to press.
  const finance = await signIn(browser, 'Finance');
  await finance.goto(period);
  await said(finance, /^Approved by /);
  await expect(finance.getByRole('definition').filter({ hasText: 'Spill at bay 2' })).toBeVisible();
  await expect(finance.locator('main').getByRole('button')).toHaveCount(0);
});
