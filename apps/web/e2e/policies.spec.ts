import type { Page } from '@playwright/test';
import { expect, expectAccessible, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const panel = (page: Page) => page.getByRole('region', { name: 'Booking policies' });
const text = (page: Page) => page.getByRole('group', { name: 'What customers read' });
const move = (page: Page) =>
  page.getByRole('switch', { name: 'Customers can move their appointment' });
const save = (page: Page) => page.getByRole('button', { name: 'Save policies' }).click();
const saved = (page: Page) => panel(page).getByText('Saved', { exact: true });

async function openSettings(page: Page, accounts: Accounts) {
  const owner = await accounts.createUser();
  await accounts.createBusiness(owner, 'Atelier Nord');
  await page.goto('/login?next=/app/settings');
  await signIn(page, owner);
  await expect(panel(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
}

test('policies can be changed and are there again later', async ({ page, accounts }) => {
  await openSettings(page, accounts);
  await expect(field(page, 'Appointments can start every')).toHaveValue('15');
  await expect(text(page)).toContainText(
    'Free cancellation up to 24 hours before. You can move your appointment until then.',
  );
  await field(page, 'Appointments can start every').selectOption('20 minutes');
  await expect(panel(page)).toContainText('Customers see 09:00, 09:20, 09:40 …');
  await field(page, 'Customers book at least').selectOption('No minimum');
  await field(page, 'Customers book at most').selectOption('6 months ahead');
  await field(page, 'Free cancellation until').selectOption('2 days before');
  await move(page).click();
  // Changes at once, before anything is saved.
  const changed =
    'Free cancellation up to 2 days before. To move your appointment, please contact us.';
  await expect(text(page)).toContainText(changed);
  await expectAccessible(page);
  await save(page);
  await expect(saved(page)).toBeVisible();

  await page.reload();
  await expect(field(page, 'Appointments can start every')).toHaveValue('20');
  await expect(field(page, 'Customers book at least')).toHaveValue('0');
  await expect(field(page, 'Customers book at most')).toHaveValue('180');
  await expect(field(page, 'Free cancellation until')).toHaveValue('2880');
  await expect(move(page)).not.toBeChecked();
  await expect(text(page)).toContainText(changed);
});

test('saving policies keeps what was typed into the profile', async ({ page, accounts }) => {
  await openSettings(page, accounts);
  await field(page, 'Business name').fill('Salon Sol');
  await field(page, 'Phone').fill('+45 12 34 56 78');
  await field(page, 'Customers book at most').selectOption('1 week ahead');
  await save(page);
  await expect(saved(page)).toBeVisible();
  await expect(field(page, 'Business name')).toHaveValue('Salon Sol');
  await expect(field(page, 'Phone')).toHaveValue('+45 12 34 56 78');
  await expect(field(page, 'Customers book at most')).toHaveValue('7');
  // "Saved" is about what is on the screen now.
  await move(page).click();
  await expect(saved(page)).toHaveCount(0);
});
