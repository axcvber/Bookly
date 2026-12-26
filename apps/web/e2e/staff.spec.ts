import type { Page } from '@playwright/test';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const heading = (page: Page, name = 'Staff') => page.getByRole('heading', { name, exact: true });
const tick = (page: Page, name: string) => dialog(page).getByRole('checkbox', { name });
/** What people click: the box itself is hidden. */
const tile = (page: Page, name: string) => dialog(page).locator('label').filter({ hasText: name });
const names = (page: Page) =>
  page.getByRole('region', { name: 'All staff' }).getByRole('listitem').getByRole('link');

async function openStaff(page: Page, accounts: Accounts, services: string[] = []) {
  const owner = await accounts.createUser();
  const business = await accounts.createBusiness(owner, 'Atelier Nord');
  for (const name of services) await accounts.createService(owner, business.id, name);
  await page.goto('/login?next=/app/staff');
  await signIn(page, owner);
  await expect(heading(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  return { owner, ...business };
}

async function choose(page: Page, name: string, action: string) {
  await clickUntil(button(page, `Actions for ${name}`), page.getByRole('menu'));
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

/** Adds someone, whose page then opens, and goes back to the list. */
async function addPerson(page: Page, name: string) {
  await clickUntil(button(page, 'Add staff member').first(), dialog(page));
  await field(page, 'Name').fill(name);
  await dialog(page).getByRole('button', { name: 'Add staff member' }).click();
  await expect(heading(page, name)).toBeVisible();
  await page.getByRole('link', { name: 'All staff' }).click();
  await expect(heading(page)).toBeVisible();
}

test('someone can be added, with a photo, a login and services', async ({ page, accounts }) => {
  const { owner } = await openStaff(page, accounts, ['Haircut', 'Colour']);
  await expect(page.getByText('No staff yet')).toBeVisible();
  await clickUntil(button(page, 'Add staff member'), dialog(page));
  await field(page, 'Name').fill('Maren Lindholm');
  await field(page, 'Job title').fill('Senior stylist');
  await field(page, 'Login').selectOption(owner.email);
  await expect(tick(page, 'Haircut')).toBeChecked();
  await tile(page, 'Colour').click();
  await dialog(page).getByRole('button', { name: 'Add staff member' }).click();

  await expect(heading(page, 'Maren Lindholm')).toBeVisible();
  await expect(page).toHaveURL(/\/app\/staff\/[0-9a-f-]{36}$/);
  // Also not in the list, which stays in memory: it would show up again on the way back.
  await expect(page.locator('[role=dialog]')).toHaveCount(0);
  const main = page.getByRole('main');
  await expect(main).toContainText('Senior stylist');
  const services = main.getByRole('list', { name: 'Assigned services' }).getByRole('listitem');
  await expect(services).toHaveText(['Haircut']);
  await page.waitForLoadState('networkidle');

  await clickUntil(button(page, 'Edit'), dialog(page));
  await field(page, 'Name').fill('Maren L.');
  await dialog(page)
    .getByLabel('File for the photo')
    .setInputFiles('../../docs/design/screens/images/maren.jpg');
  await expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible();
  // Saving the photo leaves the form as it is.
  await expect(field(page, 'Name')).toHaveValue('Maren L.');
  await expect(field(page, 'Login')).toContainText(owner.email);
  await tile(page, 'Colour').click();
  await button(page, 'Save').click();
  await expect(heading(page, 'Maren L.')).toBeVisible();
  await expect(services).toHaveText(['Haircut', 'Colour']);
  await expect(main.locator('img')).toHaveAttribute('src', /\/staff-.+\.jpg$/);
  await expect(button(page, 'Edit')).toBeFocused();

  await clickUntil(button(page, 'Edit'), dialog(page));
  await button(page, 'Remove photo').click();
  await expect(page.getByRole('img', { name: 'Your photo' })).toHaveCount(0);
  await button(page, 'Cancel').click();

  // A login belongs to one person.
  await page.getByRole('link', { name: 'All staff' }).click();
  await clickUntil(button(page, 'Add staff member'), dialog(page));
  await expect(field(page, 'Login').getByRole('option')).toHaveText(['No login']);
});

test('online booking can be switched off', async ({ page, accounts }) => {
  await openStaff(page, accounts);
  await addPerson(page, 'Maren');
  await names(page).getByText('Maren').click();
  const bookable = page.getByRole('switch', { name: 'Bookable online' });
  await expect(bookable).toBeChecked();
  await page.waitForLoadState('networkidle');
  // It moves at once, so only the answer says that it is saved.
  const saved = page.waitForResponse((response) => response.request().method() === 'POST');
  await bookable.click();
  await expect(bookable).not.toBeChecked();
  await (await saved).finished();
  await page.reload();
  await expect(bookable).not.toBeChecked();
  await expect(page.getByText('Nobody can book Maren without one.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'All staff' }).click();
  await expect(page.getByText('Not bookable online')).toBeVisible();
});

test('staff can be ordered, archived and restored', async ({ page, accounts }) => {
  const { owner } = await openStaff(page, accounts);
  await addPerson(page, 'Maren');
  await addPerson(page, 'Soren');
  await expect(names(page)).toHaveText(['Maren', 'Soren']);
  await choose(page, 'Maren', 'Move down');
  await expect(names(page)).toHaveText(['Soren', 'Maren']);
  await expect(page.getByText('Maren is now 2 of 2')).toBeAttached();
  await expect(button(page, 'Actions for Maren')).toBeFocused();

  await choose(page, 'Maren', 'Edit');
  await field(page, 'Login').selectOption(owner.email);
  await button(page, 'Save').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, 'Actions for Maren')).toBeFocused();

  await choose(page, 'Maren', 'Archive');
  await expect(dialog(page)).toContainText('can still sign in');
  await button(page, 'Archive').click();
  await expect(names(page)).toHaveText(['Soren']);
  await expect(heading(page)).toBeFocused();
  await page.getByText('Archived staff (1)').click();
  await expectAccessible(page);
  await button(page, 'Restore Maren').click();
  await expect(names(page)).toHaveText(['Soren', 'Maren']);
  await expect(heading(page)).toBeFocused();
});

test('someone added by mistake can be deleted, but nobody with appointments', async ({
  page,
  accounts,
}) => {
  const { owner, id: tenantId } = await openStaff(page, accounts);
  const { id: staffId } = await accounts.createStaff(owner, tenantId, 'Soren');
  await accounts.createAppointment({
    ...{ tenantId, staffId, status: 'cancelled' },
    ...{ startsAt: new Date('2027-01-04T09:00Z'), endsAt: new Date('2027-01-04T10:00Z') },
  });
  await addPerson(page, 'Maren');
  for (const name of ['Soren', 'Maren']) {
    await choose(page, name, 'Archive');
    await button(page, 'Archive').click();
    await expect(dialog(page)).toHaveCount(0);
  }
  await page.getByText('Archived staff (2)').click();
  await expect(button(page, 'Restore Soren')).toBeVisible();
  await expect(button(page, 'Delete Soren permanently')).toHaveCount(0);

  await button(page, 'Delete Maren permanently').click();
  await expect(dialog(page)).toContainText('This cannot be undone.');
  await expectAccessible(page);
  await button(page, 'Delete').click();
  await expect(page.getByText('Archived staff (1)')).toBeVisible();
  await expect(button(page, 'Restore Maren')).toHaveCount(0);
  await expect(page.getByText('Maren is deleted')).toBeAttached();
  await expect(heading(page)).toBeFocused();
});

test('mistakes are explained and nothing typed is lost', async ({ page, accounts }) => {
  await openStaff(page, accounts, ['Haircut', 'Colour']);
  await clickUntil(button(page, 'Add staff member'), dialog(page));
  await field(page, 'Job title').fill('Stylist');
  await tile(page, 'Colour').click();
  await dialog(page).getByRole('button', { name: 'Add staff member' }).click();
  await expect(page.getByText('Enter a name of up to 100 characters.')).toBeVisible();
  await expect(field(page, 'Name')).toBeFocused();
  await expect(field(page, 'Job title')).toHaveValue('Stylist');
  await expect(tick(page, 'Colour')).not.toBeChecked();
  await expect(tick(page, 'Haircut')).toBeChecked();
  await expectAccessible(page);
});

test('a service says who offers it', async ({ page, accounts }) => {
  await openStaff(page, accounts, ['Haircut']);
  await addPerson(page, 'Maren');
  await addPerson(page, 'Soren');
  await page.goto('/app/services');
  await page.waitForLoadState('networkidle');
  const list = page.getByRole('region', { name: 'All services' });
  await expect(list).toContainText('Haircut');
  await expect(list).not.toContainText('Nobody offers this');

  await choose(page, 'Haircut', 'Edit');
  await tile(page, 'Maren').click();
  await tile(page, 'Soren').click();
  await button(page, 'Save service').click();
  await expect(list).toContainText('Nobody offers this');
  await choose(page, 'Haircut', 'Edit');
  await expect(tick(page, 'Maren')).not.toBeChecked();
  await tile(page, 'Soren').click();
  await expectAccessible(page);
  await button(page, 'Save service').click();
  await expect(list).not.toContainText('Nobody offers this');

  await page.goto('/app/staff');
  const row = (name: string) => page.getByRole('listitem').filter({ hasText: name });
  await expect(row('Maren')).toContainText('No services');
  await expect(row('Soren')).toContainText('1 service');
});

test('unknown and archived people are not found', async ({ page, accounts }) => {
  await openStaff(page, accounts);
  await addPerson(page, 'Maren');
  const path = await names(page).getAttribute('href');
  await page.waitForLoadState('networkidle');
  await choose(page, 'Maren', 'Archive');
  await button(page, 'Archive').click();
  await expect(page.getByText('No staff yet')).toBeVisible();
  for (const address of [path ?? '', '/app/staff/nobody']) {
    await page.goto(address);
    await expect(page.getByText('Page not found')).toBeVisible();
  }
});
