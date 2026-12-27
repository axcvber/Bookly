import type { Page } from '@playwright/test';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

const password = 'a-good-password';
const newPassword = 'an-even-better-one';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

/** On a phone the pages are behind the menu button. */
async function openSections(page: Page, isMobile: boolean) {
  if (isMobile) {
    await clickUntil(page.getByRole('button', { name: 'Open menu' }), page.getByRole('dialog'));
  }
  return page.getByRole('navigation', { name: 'Main' });
}

async function isPhone(page: Page) {
  return (page.viewportSize()?.width ?? 0) < 1024;
}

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

test('from signing up to an own dashboard, and back in', async ({ page, accounts }) => {
  const email = accounts.newEmail();
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(heading(page, 'Create your account')).toBeVisible();
  await signUp(page, email);

  await page.goto(await accounts.linkFrom(email, 'Confirm your email'));
  await page.getByRole('button', { name: 'Confirm email' }).click();

  await expect(heading(page, 'Create your business')).toBeVisible();
  await expect(page.getByLabel('Time zone')).not.toHaveValue('');
  await page.getByLabel('Business name').fill('Atelier Nord');
  await page.getByLabel('Time zone').selectOption('Europe/Copenhagen');
  await page.getByLabel('Currency').selectOption('DKK');
  await page.getByRole('button', { name: 'Create business' }).click();

  // The setup goes on from here, see onboarding.spec.ts.
  await expect(heading(page, 'What can customers book?')).toBeVisible();
  await page.getByRole('link', { name: 'Finish later' }).click();
  await expect(heading(page, 'Calendar')).toBeVisible();
  await openSwitcher(page, 'Atelier Nord');
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(heading(page, 'Sign in')).toBeVisible();
  // Next.js keeps earlier pages in memory. The next person must not find them.
  expect(await page.content()).not.toContain('Atelier Nord');

  // The dashboard sends people to sign in and brings them back.
  await page.goto('/app/services');
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fservices$/);
  await signIn(page, { email, password });
  await expect(heading(page, 'Services')).toBeVisible();
});

test('a mistake does not empty the form for a new business', async ({ page, accounts }) => {
  await page.goto('/login');
  await signIn(page, await accounts.createUser());
  await expect(heading(page, 'Create your business')).toBeVisible();
  // Only spaces: the browser accepts it, the server does not.
  await field(page, 'Business name').fill('   ');
  await field(page, 'Time zone').selectOption('Asia/Tokyo');
  await field(page, 'Currency').selectOption('JPY');
  await page.getByRole('button', { name: 'Create business' }).click();
  await expect(page.getByText('Enter a name of up to 100 characters.')).toBeVisible();
  await expect(field(page, 'Time zone')).toHaveValue('Asia/Tokyo');
  await expect(field(page, 'Currency')).toHaveValue('JPY');
});

test('a deleted account is signed out, also with a form still open', async ({ page, accounts }) => {
  const user = await accounts.createUser();
  await page.goto('/login');
  await signIn(page, user);
  await expect(heading(page, 'Create your business')).toBeVisible();
  await field(page, 'Business name').fill('Atelier Nord');
  await field(page, 'Time zone').selectOption('Europe/Copenhagen');
  await field(page, 'Currency').selectOption('DKK');
  await accounts.deleteUser(user);
  await page.getByRole('button', { name: 'Create business' }).click();
  await expect(heading(page, 'Sign in')).toBeVisible();
  await page.goto('/onboarding');
  await expect(heading(page, 'Sign in')).toBeVisible();
});

test('a deleted account can open an invitation as someone new', async ({ page, accounts }) => {
  const owner = await accounts.createUser();
  const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
  const path = await accounts.invite(owner, id, accounts.newEmail(), 'staff');
  const user = await accounts.createUser();
  await page.goto('/login');
  await signIn(page, user);
  await expect(heading(page, 'Create your business')).toBeVisible();
  await accounts.deleteUser(user);
  await page.goto(path);
  await expect(page.getByRole('link', { name: 'Create an account' })).toBeVisible();
});

test('the confirmation link works in another browser, and only the button uses it up', async ({
  page,
  browser,
  accounts,
}) => {
  const email = accounts.newEmail();
  await page.goto('/signup');
  await signUp(page, email);
  const link = await accounts.linkFrom(email, 'Confirm your email');

  // A mail scanner opens it first.
  await page.request.get(link);

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await other.getByRole('button', { name: 'Confirm email' }).click();
  await expect(heading(other, 'Create your business')).toBeVisible();
  await other.context().close();

  await page.goto(link);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByText('This link does not work any more')).toBeVisible();
});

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

test('signing up with an address that has an account leads to signing in', async ({
  page,
  accounts,
}) => {
  const user = await accounts.createUser();
  await page.goto('/signup?next=/invite/x');
  await field(page, 'Email').fill(user.email);
  await field(page, 'Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(heading(page, 'You already have an account')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Use another email address' }).click();
  await expect(heading(page, 'Create your account')).toBeVisible();
  await field(page, 'Email').fill(user.email);
  await field(page, 'Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('link', { name: 'Sign in with password' }).click();
  await expect(heading(page, 'Sign in')).toBeVisible();
  await signIn(page, user);
  // Still on the way to the invitation.
  await expect(page.getByRole('button', { name: 'Accept invitation' })).toBeVisible();
});

test('an account from Google can add a password, and is told about it', async ({
  page,
  accounts,
}) => {
  const email = await accounts.createUserWithoutPassword();
  await page.goto('/forgot-password');
  await field(page, 'Email').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(heading(page, 'Check your email')).toBeVisible();
  await page.goto(await accounts.linkFrom(email, 'Choose a new password'));
  await field(page, 'New password').fill(newPassword);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(heading(page, 'Create your business')).toBeVisible();
  expect(await accounts.linkFrom(email, 'Your password was changed')).toBe('/forgot-password');

  await page.context().clearCookies();
  await page.goto('/login');
  await signIn(page, { email, password: newPassword });
  await expect(heading(page, 'Create your business')).toBeVisible();
});

test('signing up twice before confirming sends the link again', async ({ page, accounts }) => {
  const email = accounts.newEmail();
  for (let time = 0; time < 2; time++) {
    await page.goto('/signup');
    await signUp(page, email);
  }
});

test('an unconfirmed address can ask for the link again', async ({ page, accounts }) => {
  const email = accounts.newEmail();
  await page.goto('/signup');
  await signUp(page, email);
  await page.goto('/login');
  await signIn(page, { email, password });
  await expect(page.getByText('Confirm your email address first.')).toBeVisible();
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Send again' }).click();
  await expect(page.getByText('We sent a new link')).toBeVisible();
});

test('signing in never leads to another site', async ({ page, accounts }) => {
  const user = await accounts.createUser();
  await page.goto('/login?next=//example.com');
  await signIn(page, user);
  await expect(heading(page, 'Create your business')).toBeVisible();
  expect(new URL(page.url()).host).toBe('localhost:3100');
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

  test('the wrong account is told so, and can switch', async ({ page, accounts }) => {
    const [owner, invited, wrong] = await Promise.all([
      accounts.createUser(),
      accounts.createUser(),
      accounts.createUser(),
    ]);
    const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
    const link = await accounts.invite(owner, id, invited.email, 'admin');

    await page.goto(link);
    await page.getByRole('link', { name: 'Sign in' }).click();
    await signIn(page, wrong);
    await page.getByRole('button', { name: 'Accept invitation' }).click();
    await expect(page.getByText('sent to another email address')).toBeVisible();

    await page.getByRole('button', { name: 'Use another account' }).click();
    await signIn(page, invited);
    await page.getByRole('button', { name: 'Accept invitation' }).click();
    await expect(heading(page, 'Calendar')).toBeVisible();
  });

  test('a replaced link says what to do', async ({ page, accounts }) => {
    const [owner, invited] = await Promise.all([accounts.createUser(), accounts.createUser()]);
    const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
    const old = await accounts.invite(owner, id, invited.email, 'staff');
    await accounts.invite(owner, id, invited.email, 'staff');
    await page.goto(`/login?next=${old}`);
    await signIn(page, invited);
    await page.getByRole('button', { name: 'Accept invitation' }).click();
    await expect(page.getByText('Ask for a new link')).toBeVisible();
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
      const sections = await openSections(page, await isPhone(page));
      await sections.getByRole('link', { name }).click();
      await expect(heading(page, name)).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }

    await page.context().clearCookies();
    await page.goto('/login');
    await signIn(page, staff);
    await expect(heading(page, 'Calendar')).toBeVisible();
    const sections = await openSections(page, await isPhone(page));
    await expect(sections.getByRole('link')).toHaveText(['Calendar', 'Staff']);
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
  if (await isPhone(page)) {
    await openSections(page, true);
    await expectAccessible(page);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('pages arrive complete, with their title', async ({ page, context, accounts }) => {
    for (const [path, name, title] of [
      ['/login', 'Sign in', 'Sign in – Bookly'],
      ['/signup', 'Create your account', 'Create an account – Bookly'],
      ['/reset-password?token_hash=x', 'Choose a new password', 'Choose a new password – Bookly'],
      ['/auth/confirm?token_hash=x', 'Confirm your email', 'Confirm your email – Bookly'],
      ['/invite/x', 'Join your team on Bookly', 'Invitation – Bookly'],
    ] as const) {
      await page.goto(path);
      await expect(heading(page, name)).toBeVisible();
      await expect(page).toHaveTitle(title);
    }

    const [owner, staff] = await Promise.all([accounts.createUser(), accounts.createUser()]);
    const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
    await accounts.acceptInvitation(staff, await accounts.invite(owner, id, staff.email, 'staff'));
    await page.goto('/login');
    await signIn(page, staff);
    await expect(heading(page, 'Calendar')).toBeVisible();
    await expect(switcher(page, /Atelier Nord/)).toBeVisible();

    // The browser gets only what the page shows, not everything the API sent.
    expect(await page.content()).not.toContain('Europe/Copenhagen');

    // The content of a page for other roles does not even leave the server.
    const forbidden = await context.request.get('/app/customers');
    expect(await forbidden.text()).not.toContain('No customers yet');
  });
});

test('the menu does not show up again after creating a business', async ({ page, accounts }) => {
  const owner = await accounts.createUser();
  await accounts.createBusiness(owner, 'Atelier Nord');
  await page.goto('/login?next=/app/staff');
  await signIn(page, owner);
  await page.waitForLoadState('networkidle');
  await clickUntil(page.getByRole('button', { name: 'Atelier Nord' }), page.getByRole('menu'));
  await page.getByRole('menuitem', { name: 'Create a business' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('button', { name: 'Create business' })).toBeVisible();
  // Also not in the page before, which stays in memory.
  await expect(page.locator('[role=menu]')).toHaveCount(0);
});
