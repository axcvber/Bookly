import type { Page } from '@playwright/test';
import { chooseOption, clickUntil, expect, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const heading = (page: Page, name = 'Staff') => page.getByRole('heading', { name, exact: true });
const tick = (page: Page, name: string) => dialog(page).getByRole('checkbox', { name });
/** What people click: the box itself is hidden. */
const tile = (page: Page, name: string) => dialog(page).locator('label').filter({ hasText: name });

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

test('someone can be added, with a photo, a login and services', async ({ page, accounts }) => {
  const { owner } = await openStaff(page, accounts, ['Haircut', 'Colour']);
  await expect(page.getByText('No staff yet')).toBeVisible();
  await clickUntil(button(page, 'Add staff member'), dialog(page));
  await field(page, 'Name').fill('Maren Lindholm');
  await field(page, 'Job title').fill('Senior stylist');
  await chooseOption(page, 'Login', owner.email);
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
  await clickUntil(field(page, 'Login'), page.getByRole('listbox'));
  await expect(page.getByRole('option')).toHaveText(['No login']);
});
