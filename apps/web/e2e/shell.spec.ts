import type { Page } from '@playwright/test';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

const password = 'a-good-password';
const newPassword = 'an-even-better-one';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

/** On a phone the pages are behind the menu button. */
const sections = (page: Page) => page.getByRole('navigation', { name: 'Main' });

/** There is one for phones and one for desktops, and styles hide the other. */
const switcher = (page: Page, name: RegExp) => page.getByRole('button', { name }).first();

async function openSwitcher(page: Page, name: string) {
  await clickUntil(switcher(page, new RegExp(name)), page.getByRole('menu'));
}

async function signUp(page: Page, email: string) {
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(heading(page, 'Check your email')).toBeVisible();
}

test('a new password replaces the old one and signs other devices out', async ({
  page,
  browser,
  accounts,
}) => {
  const user = await accounts.createUser();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(heading(page, 'Forgot your password?')).toBeVisible();
  await field(page, 'Email').fill(user.email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(heading(page, 'Check your email')).toBeVisible();
  const link = await accounts.linkFrom(user.email, 'Choose a new password');

  const other = await (await browser.newContext()).newPage();
  await other.goto('/login');
  await signIn(other, user);
  await expect(heading(other, 'Create your business')).toBeVisible();
  const refresh = async () => {
    const cookies = await other.context().cookies();
    const parts = cookies.filter(({ name }) => /auth-token/.test(name));
    const value = parts
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((part) => part.value)
      .join('');
    const json = Buffer.from(value.replace(/^base64-/, ''), 'base64url').toString();
    const { refresh_token } = JSON.parse(json) as { refresh_token: string };
    const response = await fetch(
      `${process.env['SUPABASE_URL']}/auth/v1/token?grant_type=refresh_token`,
      {
        method: 'POST',
        headers: {
          apikey: process.env['SUPABASE_PUBLISHABLE_KEY'] ?? '',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ refresh_token }),
      },
    );
    return response.status;
  };

  await page.goto(link);
  // Too short: the link must still work afterwards.
  await field(page, 'New password').evaluate((input) => input.removeAttribute('minlength'));
  await field(page, 'New password').fill('short');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Use 8 to 72' })).toBeVisible();
  await field(page, 'New password').fill(newPassword);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(heading(page, 'Create your business')).toBeVisible();
  expect(await refresh()).toBe(400);
  await other.context().close();

  await page.goto(link);
  await field(page, 'New password').fill('yet-another-one');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('This link does not work any more')).toBeVisible();

  await page.context().clearCookies();
  await page.goto('/login');
  await signIn(page, user);
  await expect(page.getByText('The email address or password is not right.')).toBeVisible();
  await expect(field(page, 'Email')).toHaveValue(user.email);
  await signIn(page, { email: user.email, password: newPassword });
  await expect(heading(page, 'Create your business')).toBeVisible();
});

test('signing in and resetting never tell whether an address has an account', async ({
  page,
  accounts,
}) => {
  const { email } = await accounts.createUser();
  const unknown = accounts.newEmail();
  const answer = async () =>
    (await page.locator('main').innerText()).replaceAll(email, '…').replaceAll(unknown, '…');

  const answers: Record<string, string[]> = { login: [], forgot: [] };
  for (const address of [email, unknown]) {
    await page.goto('/login');
    await signIn(page, { email: address, password: 'wrong-password' });
    await expect(page.getByText('is not right')).toBeVisible();
    answers['login']?.push(await answer());

    // Twice, because Supabase refuses a quick second email to a real account.
    for (let time = 0; time < 2; time++) {
      await page.goto('/forgot-password');
      await field(page, 'Email').fill(address);
      await page.getByRole('button', { name: 'Send the link' }).click();
      await expect(heading(page, 'Check your email')).toBeVisible();
    }
    answers['forgot']?.push(await answer());
  }
  for (const [where, [known, other]] of Object.entries(answers)) expect(known, where).toBe(other);
});

test.describe('invitations', () => {
  test('a new colleague signs up through the link', async ({ page, accounts }) => {
    const owner = await accounts.createUser();
    const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
    const email = accounts.newEmail();
    await page.goto(await accounts.invite(owner, id, email, 'staff'));
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(heading(page, 'Create your account')).toBeVisible();
    await signUp(page, email);
    await page.goto(await accounts.linkFrom(email, 'Confirm your email'));
    await page.getByRole('button', { name: 'Confirm email' }).click();
    await page.getByRole('button', { name: 'Accept invitation' }).click();
    await expect(heading(page, 'Calendar')).toBeVisible();
    await expect(switcher(page, /Atelier Nord\s*Staff/)).toBeVisible();
  });
});

test.describe('dashboard', () => {
  test('switches the business, and ignores a changed cookie', async ({ page, accounts }) => {
    const [user, stranger] = await Promise.all([accounts.createUser(), accounts.createUser()]);
    await accounts.createBusiness(user, 'Atelier Nord');
    await accounts.createBusiness(user, 'Atelier Syd');
    const foreign = await accounts.createBusiness(stranger, 'Secret Salon');

    await page.goto('/login');
    await signIn(page, user);
    await expect(heading(page, 'Calendar')).toBeVisible();
    await openSwitcher(page, 'Atelier (Nord|Syd)');
    expect(new URL(page.url()).pathname).toBe('/app/calendar');
    const other = page.getByRole('menuitemradio', { checked: false });
    const name = (await other.innerText()).trim();
    await other.click();
    await expect(switcher(page, new RegExp(name))).toBeVisible();
    await page.reload();
    await expect(switcher(page, new RegExp(name))).toBeVisible();

    await page
      .context()
      .addCookies([{ name: 'bookly-business', value: foreign.id, url: 'http://localhost:3100' }]);
    await page.reload();
    await expect(switcher(page, /Atelier/)).toBeVisible();
    await expect(page.getByText('Secret Salon')).toHaveCount(0);
  });

  test('shows every section to owners, and staff only theirs', async ({ page, accounts }) => {
    const [owner, staff] = await Promise.all([accounts.createUser(), accounts.createUser()]);
    const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
    await accounts.acceptInvitation(staff, await accounts.invite(owner, id, staff.email, 'staff'));

    await page.goto('/login');
    await signIn(page, owner);
    await expect(heading(page, 'Calendar')).toBeVisible();
    for (const name of ['Customers', 'Services', 'Staff', 'Analytics', 'Settings', 'Calendar']) {
      await sections(page).getByRole('link', { name }).click();
      await expect(heading(page, name)).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }

    await page.context().clearCookies();
    await page.goto('/login');
    await signIn(page, staff);
    await expect(heading(page, 'Calendar')).toBeVisible();
    await expect(sections(page).getByRole('link')).toHaveText(['Calendar', 'Schedule']);
    for (const path of ['customers', 'services', 'analytics', 'settings']) {
      await page.goto(`/app/${path}`);
      await expect(page.getByText('Page not found')).toBeVisible();
    }
  });
});

test('every page is accessible and fits the screen', async ({ page, accounts }) => {
  const user = await accounts.createUser();
  for (const [path, title] of [
    ['/login?error=callback', 'Sign in'],
    ['/signup', 'Create your account'],
    ['/forgot-password', 'Forgot your password?'],
    ['/reset-password?token_hash=x', 'Choose a new password'],
    ['/auth/confirm?token_hash=x', 'Confirm your email'],
    ['/invite/x', 'Join your team on Bookly'],
  ] as const) {
    await page.goto(path);
    await expect(heading(page, title)).toBeVisible();
    await expectAccessible(page);
  }
  await page.goto('/login');
  await signIn(page, user);
  await expect(heading(page, 'Create your business')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/invite/x');
  await expect(page.getByRole('button', { name: 'Accept invitation' })).toBeVisible();
  await expectAccessible(page);

  await accounts.createBusiness(user, 'Atelier Nord with a very long name that does not fit');
  await page.goto('/app/calendar');
  await expect(heading(page, 'Calendar')).toBeVisible();
  await expectAccessible(page);
  await openSwitcher(page, 'Atelier Nord');
  await expect(page.getByRole('menu')).toBeVisible();
  // An open menu always floats outside the landmarks of the page.
  await expectAccessible(page, { ignore: ['region'] });
  await page.keyboard.press('Escape');
});
