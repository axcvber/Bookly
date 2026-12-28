import type { Page } from '@playwright/test';
import { chooseOption, clickUntil, expect, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const block = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { name: 'Services', exact: true });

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
  if (category) await chooseOption(page, 'Category', category);
  await dialog(page).getByRole('button', { name: 'Add service' }).click();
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
