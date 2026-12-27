import type { Page } from '@playwright/test';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

async function addService(page: Page, { name = 'Haircut', minutes = '45', price = '85' } = {}) {
  await field(page, 'Name').fill(name);
  await field(page, 'Duration in minutes').fill(minutes);
  await field(page, 'Price in EUR').fill(price);
  await button(page, 'Add service').click();
}

/** Signed in as the owner of a business with nothing in it. */
async function open(page: Page, accounts: Accounts, path: string) {
  const owner = await accounts.createUser();
  const business = await accounts.createBusiness(owner, 'Atelier Nord');
  await page.goto(`/login?next=${path}`);
  await signIn(page, owner);
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  await page.waitForLoadState('networkidle');
  return { owner, business };
}

/** Until customers can book, without the pages. */
async function fill(
  accounts: Accounts,
  owner: Awaited<ReturnType<Accounts['createUser']>>,
  id: string,
) {
  const { id: serviceId } = await accounts.createService(owner, id, 'Haircut');
  const { id: staffId } = await accounts.createStaff(owner, id, 'Maren', {
    serviceIds: [serviceId],
  });
  return { serviceId, staffId };
}

test('a new owner gets from signing up to a first booking', async ({ page, browser, accounts }) => {
  const email = accounts.newEmail();
  await page.goto('/signup');
  await page.waitForLoadState('networkidle');
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill('a-good-password');
  await button(page, 'Create account').click();
  await page.goto(await accounts.linkFrom(email, 'Confirm your email'));
  await button(page, 'Confirm email').click();

  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await field(page, 'Business name').fill('Atelier Nord');
  await field(page, 'Time zone').selectOption('Europe/Copenhagen');
  await field(page, 'Currency').selectOption('EUR');
  await button(page, 'Create business').click();

  await expect(page).toHaveURL('/onboarding/services');
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  await expect(button(page, 'Continue')).toBeDisabled();
  await expectAccessible(page);
  await addService(page);
  await expect(panel(page, 'Your services')).toContainText('45 min · €85');
  await expect(heading(page, 'What can customers book?')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your services' })).toBeFocused();
  await expectAccessible(page);
  await link(page, 'Continue').click();

  await expect(heading(page, 'Who can customers book?')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'This is me' })).toBeChecked();
  await expect(page.getByText('40 h a week')).toBeVisible();
  await expectAccessible(page);
  await field(page, 'Name').fill('Maren Lindholm');
  await page.getByRole('switch', { name: 'Works on Friday' }).click();
  await button(page, 'Add person').click();
  await expect(panel(page, 'Your team')).toContainText('Maren Lindholm');
  await expect(panel(page, 'Your team')).toContainText('32 h a week');
  await expectAccessible(page);
  await link(page, 'Continue').click();

  await expect(heading(page, 'Your booking page')).toBeVisible();
  const slug = `atelier-${email.slice(0, 8)}`;
  await field(page, 'Web address').fill(slug);
  await field(page, 'Phone (optional)').fill('+45 12 34 56 78');
  await expectAccessible(page);
  await button(page, 'Publish').click();

  await expect(heading(page, 'Your booking page is online')).toBeFocused();
  const url = await page.getByLabel('Your booking link').inputValue();
  expect(url).toBe(`http://localhost:3100/b/${slug}`);
  await expectAccessible(page);

  // Someone else, without a login.
  const customer = await (await browser.newContext()).newPage();
  await customer.goto(url);
  await customer.waitForLoadState('networkidle');
  await customer.getByRole('radiogroup', { name: 'Time' }).locator('label').first().click();
  await button(customer, 'Continue').first().click();
  await field(customer, 'Name').fill('Freja Lund');
  await field(customer, 'Email').fill('freja@bookly.test');
  await button(customer, 'Book appointment').click();
  await expect(customer.getByRole('heading', { name: 'Your appointment is booked' })).toBeVisible();
  await expect(customer.getByText('Maren Lindholm')).toBeVisible();
  await customer.context().close();

  await link(page, 'Go to the calendar').click();
  await expect(heading(page, 'Calendar')).toBeVisible();
  await expect(panel(page, 'Finish setting up')).toHaveCount(0);
  await page.goto('/onboarding/publish');
  await expect(heading(page, 'Your booking page is online')).toBeVisible();
});

test('the setup can be left, and goes on where something is missing', async ({
  page,
  accounts,
}) => {
  await open(page, accounts, '/onboarding/publish');
  // Too early for the last step.
  await expect(page).toHaveURL('/onboarding/services');
  await link(page, 'Finish later').click();
  const card = panel(page, 'Finish setting up');
  await expect(card).toBeVisible();
  await expect(card.getByText('(done)')).toHaveCount(0);
  await expectAccessible(page);
  await card.getByRole('link', { name: 'Continue setup' }).click();
  await addService(page);
  await expect(panel(page, 'Your services')).toBeVisible();
  await link(page, 'Finish later').click();
  await expect(card.getByText('(done)')).toHaveCount(1);
  await card.getByRole('link', { name: 'Continue setup' }).click();
  await expect(page).toHaveURL('/onboarding/staff');
  await page.goto('/onboarding/publish');
  await expect(page).toHaveURL('/onboarding/staff');
});

test('steps can be opened again, and mistakes lose nothing', async ({ page, accounts }) => {
  await open(page, accounts, '/onboarding/services');
  await addService(page, { minutes: '2', price: 'cheap' });
  await expect(page.getByText('Enter 5 to 720 minutes.')).toBeVisible();
  await expect(page.getByText('Enter only the number, such as 85')).toBeVisible();
  await expect(field(page, 'Name')).toHaveValue('Haircut');
  await expect(field(page, 'Price in EUR')).toHaveValue('cheap');
  await field(page, 'Duration in minutes').fill('45');
  await field(page, 'Price in EUR').fill('85');
  await button(page, 'Add service').click();
  await button(page, 'Edit Haircut').click();
  await field(page, 'Price in EUR').fill('90.50');
  await button(page, 'Save service').click();
  await expect(panel(page, 'Your services')).toContainText('€90.50');

  await link(page, 'Continue').click();
  await field(page, 'Name').fill('Maren');
  await page.getByLabel('Monday, end').fill('08:00');
  await button(page, 'Add person').click();
  await expect(page.getByText('Check the marked working hours.')).toBeVisible();
  await expect(field(page, 'Name')).toHaveValue('Maren');
  await page.getByLabel('Monday, end').fill('12:00');
  await button(page, 'Add person').click();
  await expect(panel(page, 'Your team')).toContainText('35 h a week');

  // A second one, who is not the owner.
  await button(page, 'Add someone').click();
  await expect(page.getByRole('checkbox', { name: 'This is me' })).toHaveCount(0);
  await field(page, 'Name').fill('Soren');
  await button(page, 'Add person').click();
  await expect(panel(page, 'Your team').getByRole('listitem')).toHaveCount(2);
  await button(page, 'Edit Maren').click();
  await expect(page.getByLabel('Monday, end')).toHaveValue('12:00');
  await button(page, 'Cancel').click();

  // A service that comes later is offered by both.
  await link(page, 'Back').click();
  await button(page, 'Add another').click();
  await addService(page, { name: 'Colour', minutes: '90', price: '0' });
  await expect(panel(page, 'Your services')).toContainText('1 h 30 min · Free');
  await page.goto('/app/staff');
  await expect(page.getByText('2 services')).toHaveCount(2);

  await page.goto('/onboarding/publish');
  await page.waitForLoadState('networkidle');
  await field(page, 'Web address').fill('not an address!');
  await field(page, 'Phone (optional)').fill('+45 1234');
  await button(page, 'Publish').click();
  await expect(page.getByText('Use letters from a to z')).toBeVisible();
  await expect(field(page, 'Phone (optional)')).toHaveValue('+45 1234');
});

test('the preview shows everything, but nobody can book in it', async ({ page, accounts }) => {
  const { owner, business } = await open(page, accounts, '/app/services');
  await fill(accounts, owner, business.id);
  // Customers see that there is nothing yet.
  await page.goto(`/b/${business.slug}`);
  await expect(page.getByText('You cannot book Atelier Nord online at the moment.')).toBeVisible();

  await page.goto('/preview');
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('This is a preview')).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Time' }).locator('label').first().click();
  await expectAccessible(page);
  await button(page, 'Continue').first().click();
  await field(page, 'Name').fill('Me');
  await expect(button(page, 'Book appointment')).toBeDisabled();
  await expect(page.getByText('Nobody can book in the preview.')).toBeVisible();
  await expectAccessible(page);
});

test('online booking can be switched off and on again', async ({ page, accounts }) => {
  const { owner, business } = await open(page, accounts, '/app/settings');
  const section = panel(page, 'Online booking');
  await expect(section.getByRole('link', { name: 'Continue setup' })).toHaveAttribute(
    'href',
    '/onboarding/services',
  );
  await fill(accounts, owner, business.id);
  await page.reload();
  await page.waitForLoadState('networkidle');
  await section.getByRole('button', { name: 'Switch on' }).click();
  await expect(section).toContainText('Customers can book on your page.');
  await expect(section.getByLabel('Your booking link')).toHaveValue(
    `http://localhost:3100/b/${business.slug}`,
  );
  await expectAccessible(page);
  const question = page.getByRole('dialog', { name: 'Switch off online booking?' });
  await clickUntil(section.getByRole('button', { name: 'Switch off' }), question);
  await expectAccessible(page);
  await question.getByRole('button', { name: 'Switch off' }).click();
  await expect(section).toContainText('Your page shows only your contact details.');
  await page.goto('/app/calendar');
  await expect(panel(page, 'Customers cannot book online yet')).toBeVisible();
  await link(page, 'Check and publish').click();
  await expect(heading(page, 'Your booking page')).toBeVisible();
});

test('a customer who is too late is told, and nothing is booked', async ({ page, accounts }) => {
  const owner = await accounts.createUser();
  const { id, slug } = await accounts.createBusiness(owner, 'Atelier Nord');
  await fill(accounts, owner, id);
  await accounts.publish(owner, id);
  await page.goto(`/b/${slug}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('radiogroup', { name: 'Time' }).locator('label').first().click();
  await button(page, 'Continue').first().click();
  await field(page, 'Name').fill('Freja');
  await field(page, 'Email').fill('freja@bookly.test');
  await accounts.change(owner, id, 'PUT', '/published', { isPublished: false });
  await button(page, 'Book appointment').click();
  await expect(page.getByText('You cannot book Atelier Nord online at the moment.')).toBeVisible();
});

test('works with the keyboard only', async ({ page, accounts }) => {
  await open(page, accounts, '/onboarding/services');
  const tabTo = async (name: string, role: 'textbox' | 'button' | 'link' | 'spinbutton') => {
    const target = page.getByRole(role, { name, exact: true });
    for (let step = 0; step < 80; step++) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`The keyboard does not reach ${name}`);
  };
  await tabTo('Name', 'textbox');
  await page.keyboard.type('Haircut');
  await tabTo('Duration in minutes', 'spinbutton');
  await page.keyboard.type('45');
  await tabTo('Price in EUR', 'textbox');
  await page.keyboard.type('85');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Your services' })).toBeFocused();
  await tabTo('Continue', 'link');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Who can customers book?')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await tabTo('Name', 'textbox');
  await page.keyboard.type('Maren');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Your team' })).toBeFocused();
  await tabTo('Continue', 'link');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Your booking page')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await tabTo('Publish', 'button');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Your booking page is online')).toBeFocused();
});
