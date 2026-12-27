import { randomInt } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, expectAccessible, field, signIn, test } from './accounts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** As if a proxy had added it. This network is reserved, so nobody real has it. */
const comeFrom = (page: Page, address: string) =>
  page.setExtraHTTPHeaders({ 'x-forwarded-for': `1.2.3.4, ${address}` });
const newAddress = () =>
  `2001:db8:${randomInt(65536).toString(16)}:${randomInt(65536).toString(16)}::1`;

test('too many wrong passwords have to wait, but not for everyone', async ({ page, accounts }) => {
  const user = await accounts.createUser();
  await comeFrom(page, newAddress());
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  for (let time = 0; time < 10; time++) {
    await signIn(page, { email: user.email, password: `wrong ${time}` });
    await expect(page.getByText('The email address or password is not right.')).toBeVisible();
    // The answer to this attempt, not the one before.
    await expect(field(page, 'Password')).toHaveValue('');
    await expect(button(page, 'Sign in')).toBeEnabled();
  }
  // Also the right one, or trying would still tell which one it is.
  await signIn(page, user);
  await expect(page.getByText('Too many attempts. Try again in 15 minutes.')).toBeVisible();
  await expect(field(page, 'Email')).toHaveValue(user.email);
  await expectAccessible(page);

  await comeFrom(page, newAddress());
  await signIn(page, user);
  await expect(page).toHaveURL('/onboarding');
});

test('an address gets only a few emails, whether it has an account or not', async ({
  page,
  accounts,
}) => {
  for (const email of [(await accounts.createUser()).email, accounts.newEmail()]) {
    for (let time = 0; time < 4; time++) {
      await page.goto('/forgot-password');
      await page.waitForLoadState('networkidle');
      await field(page, 'Email').fill(email);
      await button(page, 'Send the link').click();
      const text = time < 3 ? 'Check your email' : 'Too many attempts. Try again in an hour.';
      await expect(page.getByText(text)).toBeVisible();
    }
  }
});

test('too many bookings have to wait, and nothing typed is lost', async ({ page, accounts }) => {
  const owner = await accounts.createUser();
  const { id, slug } = await accounts.createBusiness(owner, 'Atelier Nord');
  const { id: serviceId } = await accounts.createService(owner, id, 'Haircut');
  await accounts.createStaff(owner, id, 'Maren', { serviceIds: [serviceId] });
  await accounts.publish(owner, id);
  const address = newAddress();
  const path = `http://localhost:3101/public/businesses/${slug}/appointments`;
  for (let time = 0; time < 5; time++) {
    const headers = { 'x-visitor-address': address, 'content-type': 'application/json' };
    expect((await fetch(path, { method: 'POST', headers, body: '{}' })).status).toBe(400);
  }
  await comeFrom(page, address);
  await page.goto(`/b/${slug}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('radiogroup', { name: 'Time' }).locator('label').first().click();
  await button(page, 'Continue').first().click();
  await field(page, 'Name').fill('Freja Lund');
  await field(page, 'Email').fill('freja@bookly.test');
  await button(page, 'Book appointment').click();
  await expect(page.getByText('Too many attempts. Try again in 10 minutes.')).toBeVisible();
  await expect(field(page, 'Name')).toHaveValue('Freja Lund');
  await expectAccessible(page);
});
