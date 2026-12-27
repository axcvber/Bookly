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
