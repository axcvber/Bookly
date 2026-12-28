import type { Browser, Page } from '@playwright/test';
import { chooseOption, clickUntil, expect, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];
type User = Awaited<ReturnType<Accounts['createUser']>>;

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const row = (page: Page, email: string) => page.getByRole('listitem').filter({ hasText: email });
const roleButton = (page: Page, email: string) =>
  row(page, email).getByRole('button', { name: `change ${email}` });

async function openSettings(page: Page, user: User) {
  await page.goto('/login?next=/app/settings/team');
  await signIn(page, user);
  await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible();
}

async function chooseFromRole(page: Page, email: string, role: string, item: string) {
  await clickUntil(roleButton(page, email), page.getByRole('menu'));
  await page.getByRole(role as 'menuitem', { name: item }).click();
}

async function openBusinessMenu(page: Page, name: string) {
  const button = page.getByRole('button', { name: new RegExp(name) }).first();
  await clickUntil(button, page.getByRole('menu'));
}

/** Sends the form and returns the path of the new link. */
async function inviteThroughPage(page: Page, email: string, role = 'Staff') {
  await clickUntil(page.getByRole('button', { name: 'Invite someone' }), page.getByRole('dialog'));
  await field(page, 'Email').fill(email);
  await chooseOption(page, 'Role', role);
  await page.getByRole('button', { name: 'Send invitation' }).click();
  return linkInDialog(page);
}

async function linkInDialog(page: Page) {
  await expect(page.getByRole('heading', { name: 'Invitation sent' })).toBeVisible();
  const url = await page.getByLabel('Invitation link').inputValue();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  return new URL(url).pathname;
}

async function newPage(browser: Browser, viewport: ReturnType<Page['viewportSize']>) {
  return (await browser.newContext({ viewport })).newPage();
}

async function newTeam(accounts: Accounts, ...roles: ('admin' | 'staff')[]) {
  const [owner, ...others] = await Promise.all([
    accounts.createUser(),
    ...roles.map(() => accounts.createUser()),
  ]);
  if (!owner) throw new Error('No owner');
  const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
  // One after the other, so that the order in the list is known.
  for (const [index, user] of others.entries()) {
    const link = await accounts.invite(owner, id, user.email, roles[index] ?? 'staff');
    await accounts.acceptInvitation(user, link);
  }
  return { id, owner, others };
}

test('changing a role and removing someone take effect at once', async ({
  page,
  browser,
  accounts,
}) => {
  const { owner, others } = await newTeam(accounts, 'staff');
  const [colleague] = others;
  if (!colleague) throw new Error('No colleague');
  await openSettings(page, owner);
  const other = await newPage(browser, page.viewportSize());
  await other.goto('/login');
  await signIn(other, colleague);
  await expect(heading(other, 'Calendar')).toBeVisible();

  await chooseFromRole(page, colleague.email, 'menuitemradio', 'Admin');
  await expect(roleButton(page, colleague.email)).toContainText('Admin');
  await other.goto('/app/settings/team');
  await expect(other.getByRole('heading', { name: 'Team' })).toBeVisible();

  await chooseFromRole(page, colleague.email, 'menuitem', 'Remove from team');
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(row(page, colleague.email)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Team' })).toBeFocused();
  await other.reload();
  await expect(heading(other, 'Create your business')).toBeVisible();
  await other.context().close();
});

test('a second tab with another business does not change the wrong team', async ({
  page,
  context,
  accounts,
}) => {
  const { id, owner } = await newTeam(accounts);
  await accounts.createBusiness(owner, 'Atelier Syd');
  await openSettings(page, owner);
  await expect(page.getByRole('button', { name: /Atelier Nord/ }).first()).toBeVisible();

  const tab = await context.newPage();
  await tab.goto('/app/calendar');
  await openBusinessMenu(tab, 'Atelier Nord');
  await tab.getByRole('menuitemradio', { name: 'Atelier Syd' }).click();
  await expect(tab.getByRole('button', { name: /Atelier Syd/ }).first()).toBeVisible();

  const email = accounts.newEmail();
  await inviteThroughPage(page, email);
  expect(await accounts.openInvitations(owner, id)).toEqual([email]);
});

test('someone who is invited joins with the link in the email', async ({
  page,
  browser,
  accounts,
}) => {
  const { owner } = await newTeam(accounts);
  const colleague = await accounts.createUser();
  await openSettings(page, owner);
  await inviteThroughPage(page, colleague.email);
  await accounts.sendEmails();
  const link = await accounts.linkFrom(colleague.email, 'Join Atelier Nord on Bookly');

  const other = await newPage(browser, page.viewportSize());
  await other.goto(link);
  await other.getByRole('link', { name: 'Sign in' }).click();
  await signIn(other, colleague);
  await other.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(heading(other, 'Calendar')).toBeVisible();
  await other.context().close();
});
