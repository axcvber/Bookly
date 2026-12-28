import type { Page } from '@playwright/test';
import { chooseOption, expect, expectAccessible, field, test } from './accounts';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

async function addService(page: Page, { name = 'Haircut', minutes = '45', price = '85' } = {}) {
  await field(page, 'Name').fill(name);
  await field(page, 'Duration in minutes').fill(minutes);
  await field(page, 'Price in EUR').fill(price);
  await button(page, 'Add service').click();
}

test('a new owner gets from signing up to a first booking', async ({ page, browser, accounts }) => {
  const email = accounts.newEmail();
  await page.goto('/signup');
  await page.waitForLoadState('networkidle');
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill('a-good-password');
  await button(page, 'Create account').click();
  await page.goto(await accounts.linkFrom(email, 'Confirm your email'));
  await button(page, 'Confirm email').click();

  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await field(page, 'Business name').fill('Atelier Nord');
  await chooseOption(page, 'Time zone', 'Europe/Copenhagen');
  await chooseOption(page, 'Currency', 'EUR – Euro');
  await button(page, 'Create business').click();

  await expect(page).toHaveURL('/onboarding/services');
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  await expect(button(page, 'Continue')).toBeDisabled();
  await expectAccessible(page);
  await addService(page);
  await expect(panel(page, 'Your services')).toContainText('45 min · €85');
  await expect(heading(page, 'What can customers book?')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your services' })).toBeFocused();
  await expectAccessible(page);
  await link(page, 'Continue').click();

  await expect(heading(page, 'Who can customers book?')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'This is me' })).toBeChecked();
  await expect(page.getByText('40 h a week')).toBeVisible();
  await expectAccessible(page);
  await field(page, 'Name').fill('Maren Lindholm');
  await page.getByRole('switch', { name: 'Works on Friday' }).click();
  await button(page, 'Add person').click();
  await expect(panel(page, 'Your team')).toContainText('Maren Lindholm');
  await expect(panel(page, 'Your team')).toContainText('32 h a week');
  await expectAccessible(page);
  await link(page, 'Continue').click();

  await expect(heading(page, 'Your booking page')).toBeVisible();
  const slug = `atelier-${email.slice(0, 8)}`;
  await field(page, 'Web address').fill(slug);
  await field(page, 'Phone (optional)').fill('+45 12 34 56 78');
  await expectAccessible(page);
  await button(page, 'Publish').click();

  await expect(heading(page, 'Your booking page is online')).toBeFocused();
  const url = await page.getByLabel('Your booking link').inputValue();
  expect(url).toBe(`http://localhost:3100/b/${slug}`);
  await expectAccessible(page);

  // Someone else, without a login.
  const customer = await (await browser.newContext()).newPage();
  await customer.goto(url);
  await customer.waitForLoadState('networkidle');
  await customer.getByRole('radiogroup', { name: 'Time' }).locator('label').first().click();
  await button(customer, 'Continue').first().click();
  await field(customer, 'Name').fill('Freja Lund');
  await field(customer, 'Email').fill('freja@bookly.test');
  await button(customer, 'Book appointment').click();
  await expect(customer.getByRole('heading', { name: 'Your appointment is booked' })).toBeVisible();
  await expect(customer.getByText('Maren Lindholm')).toBeVisible();
  await customer.context().close();

  await link(page, 'Go to the calendar').click();
  await expect(heading(page, 'Calendar')).toBeVisible();
  await expect(panel(page, 'Finish setting up')).toHaveCount(0);
  await page.goto('/onboarding/publish');
  await expect(heading(page, 'Your booking page is online')).toBeVisible();
});
