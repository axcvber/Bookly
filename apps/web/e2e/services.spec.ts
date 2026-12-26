import type { Page } from '@playwright/test';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const block = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { name: 'Services', exact: true });
/** The names of the services in a block, in order. */
const names = (page: Page, name: string) =>
  block(page, name).getByRole('listitem').locator('p:first-child').filter({ visible: true });

async function openServices(page: Page, accounts: Accounts) {
  const owner = await accounts.createUser();
  const business = await accounts.createBusiness(owner, 'Atelier Nord');
  await page.goto('/login?next=/app/services');
  await signIn(page, owner);
  await expect(heading(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  return { owner, ...business };
}

async function choose(page: Page, name: string, action: string) {
  await clickUntil(button(page, `Actions for ${name}`), page.getByRole('menu'));
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

async function addService(page: Page, values: Record<string, string>, category?: string) {
  await clickUntil(button(page, 'Add service').first(), dialog(page));
  for (const [label, value] of Object.entries(values)) await field(page, label).fill(value);
  if (category) await field(page, 'Category').selectOption(category);
  await dialog(page).getByRole('button', { name: 'Add service' }).click();
  await expect(dialog(page)).toHaveCount(0);
}

async function addCategory(page: Page, name: string) {
  await clickUntil(button(page, 'Add category').first(), dialog(page));
  await field(page, 'Name').fill(name);
  await dialog(page).getByRole('button', { name: 'Add category' }).click();
  await expect(dialog(page)).toHaveCount(0);
}

const service = (name: string, price = '85') => ({
  Name: name,
  'Duration in minutes': '45',
  'Price in EUR': price,
});

test('a service can be added, edited, archived and restored', async ({ page, accounts }) => {
  await openServices(page, accounts);
  await expect(page.getByText('No services yet')).toBeVisible();
  await addService(page, {
    ...service('Haircut', '85,50'),
    Description: 'With a wash',
    'Minutes after': '10',
  });
  await expect(button(page, 'Add service')).toBeFocused();
  const list = block(page, 'All services');
  await expect(list).toContainText('45 min · 10 min after');
  await expect(list).toContainText('With a wash');
  await expect(list).toContainText('€85.50');

  await choose(page, 'Haircut', 'Edit');
  await expect(field(page, 'Price in EUR')).toHaveValue('85.50');
  await expect(field(page, 'Minutes after')).toHaveValue('10');
  await field(page, 'Name').fill('Long haircut');
  await field(page, 'Duration in minutes').fill('90');
  await field(page, 'Price in EUR').fill('0');
  await button(page, 'Save service').click();
  await expect(list).toContainText('1 h 30 min · 10 min after');
  await expect(list).toContainText('Free');
  await expect(button(page, 'Actions for Long haircut')).toBeFocused();

  await choose(page, 'Long haircut', 'Archive');
  await expect(dialog(page)).toContainText('Customers can no longer book it.');
  await button(page, 'Archive').click();
  await expect(list).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
  await page.getByText('Archived services (1)').click();
  await button(page, 'Restore Long haircut').click();
  await expect(list).toContainText('Long haircut');
  await expect(heading(page)).toBeFocused();
});

test('mistakes are explained and nothing typed is lost', async ({ page, accounts }) => {
  await openServices(page, accounts);
  await clickUntil(button(page, 'Add service'), dialog(page));
  await field(page, 'Name').fill('Haircut');
  await field(page, 'Description').fill('With a wash');
  await field(page, 'Duration in minutes').fill('3');
  await field(page, 'Price in EUR').fill('1.200');
  await dialog(page).getByRole('button', { name: 'Add service' }).click();
  await expect(page.getByText('Enter 5 to 720 minutes.')).toBeVisible();
  await expect(page.getByText('without separators for thousands')).toBeVisible();
  await expect(field(page, 'Duration in minutes')).toBeFocused();
  await expect(field(page, 'Name')).toHaveValue('Haircut');
  await expect(field(page, 'Description')).toHaveValue('With a wash');
  await expect(field(page, 'Price in EUR')).toHaveValue('1.200');
  await expectAccessible(page);

  await field(page, 'Duration in minutes').fill('45');
  await field(page, 'Price in EUR').fill('1200');
  await dialog(page).getByRole('button', { name: 'Add service' }).click();
  await expect(block(page, 'All services')).toContainText('€1,200');
});

test('services and categories can be ordered', async ({ page, accounts }) => {
  await openServices(page, accounts);
  await addCategory(page, 'Hair');
  await expect(block(page, 'Hair')).toContainText('No services in this category yet.');
  await addCategory(page, 'Nails');
  await addService(page, service('Haircut'), 'Hair');
  await addService(page, service('Blow-dry'), 'Hair');
  await addService(page, service('Consultation', '0'));
  await expect(names(page, 'Hair')).toHaveText(['Haircut', 'Blow-dry']);
  await expect(names(page, 'Other services')).toHaveText(['Consultation']);

  await choose(page, 'Haircut', 'Move down');
  await expect(names(page, 'Hair')).toHaveText(['Blow-dry', 'Haircut']);
  await expect(page.getByText('Haircut is now 2 of 2')).toBeAttached();
  await expect(button(page, 'Actions for Haircut')).toBeFocused();
  await choose(page, 'Haircut', 'Move up');
  await expect(names(page, 'Hair')).toHaveText(['Haircut', 'Blow-dry']);
  await expect(button(page, 'Actions for Haircut')).toBeFocused();
  // Colours are measured, so nothing may still fade in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await clickUntil(button(page, 'Actions for Haircut'), page.getByRole('menu'));
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled();
  // An open menu is outside of the page's regions, like every popup.
  await expectAccessible(page, { ignore: ['region'] });
  await page.keyboard.press('Escape');

  const titles = page.getByRole('heading', { level: 2 });
  await expect(titles).toHaveText(['Hair', 'Nails', 'Other services']);
  await choose(page, 'Nails', 'Move up');
  await expect(titles).toHaveText(['Nails', 'Hair', 'Other services']);
  await choose(page, 'Nails', 'Rename');
  await field(page, 'Name').fill('Hands');
  await button(page, 'Rename').click();
  await expect(titles).toHaveText(['Hands', 'Hair', 'Other services']);
  await expect(dialog(page)).toHaveCount(0);

  await choose(page, 'Consultation', 'Edit');
  await field(page, 'Category').selectOption('Hands');
  await button(page, 'Save service').click();
  await expect(names(page, 'Hands')).toHaveText(['Consultation']);
  await expect(button(page, 'Actions for Consultation')).toBeFocused();
  await expectAccessible(page);

  await choose(page, 'Hair', 'Delete');
  await expect(dialog(page)).toContainText('No service is deleted.');
  await button(page, 'Delete category').click();
  await expect(titles).toHaveText(['Hands', 'Other services']);
  await expect(names(page, 'Other services')).toHaveText(['Haircut', 'Blow-dry']);
  await expect(heading(page)).toBeFocused();
});

test('a new currency keeps the numbers, after a question', async ({ page, accounts }) => {
  await openServices(page, accounts);
  await addService(page, service('Haircut'));
  await addService(page, service('Blow-dry', '40'));

  // A form that was opened before the change must not save euros as yen.
  const other = await page.context().newPage();
  // Colours are measured, so nothing may still fade in.
  await other.emulateMedia({ reducedMotion: 'reduce' });
  await other.goto('/app/settings');
  await other.waitForLoadState('networkidle');
  await clickUntil(button(page, 'Add service'), dialog(page));
  for (const [label, value] of Object.entries(service('Colour', '110'))) {
    await field(page, label).fill(value);
  }

  await field(other, 'Currency').selectOption('JPY');
  await button(other, 'Save profile').click();
  await expect(dialog(other)).toContainText('85 EUR becomes 85 JPY. This changes 2 prices.');
  await expect(dialog(other)).toContainText('already booked keep their price and currency');
  await expectAccessible(other);
  await button(other, 'Change currency').click();
  await expect(other.getByText('Saved', { exact: true })).toBeVisible();

  await dialog(page).getByRole('button', { name: 'Add service' }).click();
  await expect(dialog(page)).toContainText('The currency of the business has changed.');
  await button(page, 'Cancel').click();
  await expect(block(page, 'All services')).toContainText('JP¥85');
  await expect(block(page, 'All services')).toContainText('JP¥40');
  await expect(block(page, 'All services')).not.toContainText('Colour');
});

test('the browser finds our icon', async ({ page, request }) => {
  await page.goto('/login');
  const icon = await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute('href');
  for (const path of [icon ?? '', '/favicon.ico']) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/^image\//);
  }
});
