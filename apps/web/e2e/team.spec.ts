import type { Browser, Page } from '@playwright/test';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];
type User = Awaited<ReturnType<Accounts['createUser']>>;

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const row = (page: Page, email: string) => page.getByRole('listitem').filter({ hasText: email });
const roleButton = (page: Page, email: string) =>
  row(page, email).getByRole('button', { name: `change ${email}` });

async function openSettings(page: Page, user: User) {
  await page.goto('/login?next=/app/settings');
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
async function inviteThroughPage(page: Page, email: string, role = 'staff') {
  await clickUntil(page.getByRole('button', { name: 'Invite someone' }), page.getByRole('dialog'));
  await field(page, 'Email').fill(email);
  await field(page, 'Role').selectOption(role);
  await page.getByRole('button', { name: 'Create link' }).click();
  return linkInDialog(page);
}

async function linkInDialog(page: Page) {
  await expect(page.getByRole('heading', { name: 'Send this link' })).toBeVisible();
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

test('inviting someone, from the button to the shared list', async ({
  page,
  browser,
  accounts,
}) => {
  const { owner } = await newTeam(accounts);
  const guest = await accounts.createUser();
  await openSettings(page, owner);
  await expect(row(page, owner.email)).toContainText('A business needs an owner');

  const link = await inviteThroughPage(page, guest.email.toUpperCase(), 'admin');
  await expect(row(page, guest.email)).toContainText(/Admin · Expires \d+ \w+ \d{4}/);
  // The link is shown once and nowhere else.
  await page.reload();
  expect(await page.content()).not.toContain(link);

  const other = await newPage(browser, page.viewportSize());
  await other.goto(`/login?next=${link}`);
  await signIn(other, guest);
  await other.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(heading(other, 'Calendar')).toBeVisible();
  await other.context().close();

  await page.reload();
  await expect(row(page, guest.email)).toContainText('Joined');
  await expect(page.getByText('Open invitations')).toHaveCount(0);

  // Inviting them again says so, and keeps what was typed.
  await clickUntil(page.getByRole('button', { name: 'Invite someone' }), page.getByRole('dialog'));
  await field(page, 'Email').fill(guest.email);
  await field(page, 'Role').selectOption('admin');
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.getByText('This person is already on the team.')).toBeVisible();
  await expect(field(page, 'Email')).toHaveValue(guest.email);
  await expect(field(page, 'Role')).toHaveValue('admin');
});

test('the link can be copied', async ({ page, context, accounts }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { owner } = await newTeam(accounts);
  await openSettings(page, owner);
  await clickUntil(page.getByRole('button', { name: 'Invite someone' }), page.getByRole('dialog'));
  await field(page, 'Email').fill('nobody');
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.getByText('Enter an email address, such as')).toBeVisible();
  await expect(field(page, 'Email')).toBeFocused();
  await field(page, 'Email').fill(accounts.newEmail());
  await page.getByRole('button', { name: 'Create link' }).click();
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await page.getByLabel('Invitation link').inputValue());
});

test('a new link and cancelling stop the old one', async ({ page, browser, accounts }) => {
  const { owner } = await newTeam(accounts);
  const guest = await accounts.createUser();
  await openSettings(page, owner);
  const first = await inviteThroughPage(page, guest.email);
  await row(page, guest.email).getByRole('button', { name: 'New link' }).click();
  const second = await linkInDialog(page);
  expect(second).not.toBe(first);

  const other = await newPage(browser, page.viewportSize());
  await other.goto(`/login?next=${first}`);
  await signIn(other, guest);
  const accept = other.getByRole('button', { name: 'Accept invitation' });
  const refused = other.getByText('This invitation does not exist or was replaced');
  await accept.click();
  await expect(refused).toBeVisible();

  await row(page, guest.email).getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Cancel invitation', exact: true }).click();
  await expect(row(page, guest.email)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Team' })).toBeFocused();
  await other.goto(second);
  await accept.click();
  await expect(refused).toBeVisible();
  await other.context().close();
});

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
  await other.goto('/app/settings');
  await expect(other.getByRole('heading', { name: 'Team' })).toBeVisible();

  await chooseFromRole(page, colleague.email, 'menuitem', 'Remove from team');
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(row(page, colleague.email)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Team' })).toBeFocused();
  await other.reload();
  await expect(heading(other, 'Create your business')).toBeVisible();
  await other.context().close();
});

test('an admin cannot change an owner or themselves', async ({ page, accounts }) => {
  const { owner, others } = await newTeam(accounts, 'admin', 'staff');
  const [admin, staff] = others;
  if (!admin || !staff) throw new Error('No team');
  await openSettings(page, admin);
  await expect(row(page, owner.email).getByRole('button')).toHaveCount(0);
  await clickUntil(roleButton(page, staff.email), page.getByRole('menu'));
  await expect(page.getByRole('menuitemradio')).toHaveText(['Admin', 'Staff']);
  await page.keyboard.press('Escape');
  await expect(roleButton(page, staff.email)).toBeFocused();

  // Nor their own role.
  await expect(row(page, admin.email)).toContainText('You');
  await expect(row(page, admin.email).getByRole('button')).toHaveCount(0);
});

test('an owner can step down when there is another one', async ({ page, accounts }) => {
  const { id, owner, others } = await newTeam(accounts, 'admin');
  const [other] = others;
  if (!other) throw new Error('No admin');
  await accounts.makeOwner(owner, id, other.email);
  await openSettings(page, owner);
  await chooseFromRole(page, owner.email, 'menuitemradio', 'Staff');
  // Their settings are gone, and so is the menu item.
  await expect(heading(page, 'Calendar')).toBeVisible();
  await expect(page.getByRole('button', { name: /Atelier Nord\s*Staff/ }).first()).toBeVisible();
  await page.goto('/app/settings');
  await expect(page.getByText('Page not found')).toBeVisible();
});

test('the last owner has to stay until there is another one', async ({ page, accounts }) => {
  const { owner, others } = await newTeam(accounts, 'admin');
  const [admin] = others;
  if (!admin) throw new Error('No admin');
  await openSettings(page, owner);
  const leave = async () => {
    await openBusinessMenu(page, 'Atelier Nord');
    await page.getByRole('menuitem', { name: 'Leave this business' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
  };
  await leave();
  await expect(page.getByText('A business needs an owner. Make someone else')).toBeVisible();
  await page.getByRole('button', { name: 'Stay' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await chooseFromRole(page, admin.email, 'menuitemradio', 'Owner');
  await page.getByRole('button', { name: 'Make owner' }).click();
  await expect(roleButton(page, admin.email)).toContainText('Owner');
  await leave();
  await expect(heading(page, 'Create your business')).toBeVisible();
});

test('staff can leave, and land in their next business', async ({ page, accounts }) => {
  const { others } = await newTeam(accounts, 'staff');
  const [staff] = others;
  if (!staff) throw new Error('No staff');
  await accounts.createBusiness(staff, 'Own Salon');
  await page.goto('/login');
  await signIn(page, staff);
  await openBusinessMenu(page, 'Atelier Nord');
  await page.getByRole('menuitem', { name: 'Leave this business' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('button', { name: /Own Salon/ }).first()).toBeVisible();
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

test('is accessible and fits the screen', async ({ page, accounts }) => {
  const { id, owner, others } = await newTeam(accounts, 'admin');
  const [admin] = others;
  if (!admin) throw new Error('No admin');
  await accounts.invite(owner, id, accounts.newEmail(), 'staff');
  await openSettings(page, owner);
  await expectAccessible(page);

  await clickUntil(roleButton(page, admin.email), page.getByRole('menu'));
  await expectAccessible(page, { ignore: ['region'] });
  await page.getByRole('menuitem', { name: 'Remove from team' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const invite = page.getByRole('button', { name: 'Invite someone' });
  await invite.focus();
  await page.keyboard.press('Enter');
  await expect(field(page, 'Email')).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(invite).toBeFocused();
});
