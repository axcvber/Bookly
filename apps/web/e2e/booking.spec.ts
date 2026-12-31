import type { Page } from '@playwright/test';

import { expect, expectAccessible, field, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const timezone = 'Europe/Copenhagen';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const group = (page: Page, name: string) => page.getByRole('radiogroup', { name, exact: true });
/** What people click: the radio button itself is hidden. */
const tile = (page: Page, name: string, choice: string) =>
  group(page, name).locator('label').filter({ hasText: choice });
const summary = (page: Page) => page.getByRole('region', { name: 'Booking summary' });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const haircut = {
  ...{ name: 'Haircut', categoryId: null, description: 'With a wash.', durationMin: 45 },
  ...{ bufferBeforeMin: 0, bufferAfterMin: 0, priceMinor: 8500, currency: 'EUR' },
};

/** Two people who work from Monday to Friday, 09:00 to 17:00. */
async function newSalon(accounts: Accounts, staffNames = ['Maren', 'Soren']) {
  const owner = await accounts.createUser();
  const { id, slug } = await accounts.createBusiness(owner, 'Atelier Nord');
  const { id: serviceId } = await accounts.createService(owner, id, 'Haircut');
  await accounts.createService(owner, id, 'Colour');
  const change = (method: string, path: string, body?: object) =>
    accounts.change(owner, id, method, path, body);
  await change('PATCH', `/services/${serviceId}`, haircut);
  const staffIds: string[] = [];
  for (const name of staffNames) {
    staffIds.push((await accounts.createStaff(owner, id, name, { serviceIds: [serviceId] })).id);
  }
  if (staffIds.length > 0) await accounts.publish(owner, id);
  return { id, slug, path: `/b/${slug}`, serviceId, staffIds, change };
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(heading(page, 'Atelier Nord')).toBeVisible();
  // Until React is ready, the choice would be lost.
  await page.waitForLoadState('networkidle');
}

/** Opens a later week, which is free whatever day it is today. */
async function chooseTime(page: Page, day: string, time: string) {
  // Loading them can still change the week.
  await expect(group(page, 'Time')).toBeVisible();
  await button(page, 'Next week').click();
  await button(page, 'Next week').click();
  await tile(page, 'Day', day).click();
  await tile(page, 'Time', time).click();
}

/** The date of a day in the week that is shown. */
async function shownDate(page: Page, label: string): Promise<string> {
  const value = await group(page, 'Day').getByRole('radio', { name: label }).getAttribute('value');
  return value ?? '';
}

async function fillIn(page: Page, email = 'freja@bookly.test') {
  await expect(heading(page, 'Your details')).toBeFocused();
  await field(page, 'Name').fill('Freja Lund');
  await field(page, 'Email').fill(email);
}

/** At this time on the clock in Copenhagen. */
function moment(date: string, time: string): Date {
  for (const offset of ['+01:00', '+02:00']) {
    const result = new Date(`${date}T${time}:00${offset}`);
    const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone: timezone });
    if (clock.format(result) === time) return result;
  }
  throw new Error('This time does not exist');
}

test('an appointment can be booked from start to end', async ({ page, accounts }) => {
  const { path } = await newSalon(accounts);
  await open(page, path);
  await expect(page).toHaveTitle('Atelier Nord – Bookly');
  // Nobody offers the other service.
  await expect(group(page, 'Service').getByRole('radio')).toHaveCount(1);
  await expect(group(page, 'Service')).toContainText('With a wash.');
  await expect(tile(page, 'Staff', 'Anyone available').getByRole('radio')).toBeChecked();
  // The first day with free times is already open.
  await expect(group(page, 'Time').getByRole('radio').first()).toBeAttached();
  await expect(summary(page)).toContainText('Pick a time');
  await expect(summary(page).getByRole('button', { name: 'Continue' })).toBeDisabled();
  await expectAccessible(page);

  await tile(page, 'Staff', 'Soren').click();
  await chooseTime(page, 'Tue', '13:15');
  await expect(summary(page)).toContainText('13:15–14:00');
  await expect(summary(page)).toContainText('Soren');
  await expect(summary(page)).toContainText('€85');
  await expect(summary(page)).toContainText('You pay at your appointment.');
  const bar = page.getByRole('group', { name: 'Your choice' });
  await expect(bar).toContainText('13:15');
  await expectAccessible(page);
  await bar.getByRole('button', { name: 'Continue' }).click();

  await expect(heading(page, 'Your details')).toBeFocused();
  await expectAccessible(page);
  await field(page, 'Phone (optional)').fill('call me');
  await button(page, 'Book appointment').click();
  await expect(page.getByText('Enter a name of up to 100 characters.')).toBeVisible();
  await expect(page.getByText('Enter an email address, such as')).toBeVisible();
  await expect(page.getByText('Enter a phone number, such as')).toBeVisible();
  await expect(field(page, 'Name')).toBeFocused();
  await expect(field(page, 'Phone (optional)')).toHaveValue('call me');
  await field(page, 'Phone (optional)').fill('');
  await field(page, 'Name').fill('Freja Lund');
  const email = accounts.newEmail();
  await field(page, 'Email').fill(email);
  await button(page, 'Book appointment').click();

  await expect(heading(page, 'Your appointment is booked')).toBeFocused();
  await expect(summary(page)).toContainText('13:15–14:00');
  await expect(summary(page)).toContainText('Soren');
  await expect(page).toHaveURL(path);
  await expect(page.getByLabel('Your link')).toHaveValue(
    /^http:\/\/localhost:3100\/manage\/[\w-]{43}$/,
  );
  await expect(page.getByRole('link', { name: 'Manage appointment' })).toBeVisible();
  await expect(page.getByText(`We send a confirmation to ${email}`)).toBeVisible();
  await expectAccessible(page);
  await accounts.sendEmails();
  const link = await accounts.linkFrom(email, 'Your appointment at Atelier Nord');
  expect(await page.getByLabel('Your link').inputValue()).toBe(`http://localhost:3100${link}`);

  // Now this time is gone, for the same person.
  await button(page, 'Book another appointment').click();
  await tile(page, 'Staff', 'Soren').click();
  await expect(group(page, 'Time')).toBeVisible();
  await button(page, 'Next week').click();
  await button(page, 'Next week').click();
  await tile(page, 'Day', 'Tue').click();
  await expect(tile(page, 'Time', '14:00')).toBeVisible();
  await expect(tile(page, 'Time', '13:15')).toHaveCount(0);
});

test('works with the keyboard only', async ({ page, accounts }) => {
  const { path } = await newSalon(accounts);
  await open(page, path);
  const focusOn = async (name: string | RegExp, role: 'radio' | 'button' | 'textbox') => {
    const target = page.getByRole(role, { name }).first();
    for (let step = 0; step < 30; step++) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`The keyboard does not reach ${String(name)}`);
  };
  await focusOn('Anyone available', 'radio');
  await page.keyboard.press('ArrowRight');
  await expect(tile(page, 'Staff', 'Maren').getByRole('radio')).toBeFocused();
  await expect(group(page, 'Time').getByRole('radio').first()).toBeAttached();
  // Until her times are there, the keyboard skips the old ones.
  await expect(group(page, 'Time')).not.toHaveAttribute('inert');
  const first = await group(page, 'Time').locator('label').first().innerText();
  await focusOn(first, 'radio');
  await page.keyboard.press('Space');
  await expect(summary(page)).toContainText(first);
  await focusOn('Continue', 'button');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Your details')).toBeFocused();
  await focusOn('Name', 'textbox');
  await page.keyboard.type('Freja Lund');
  await page.keyboard.press('Tab');
  await page.keyboard.type('freja@bookly.test');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Your appointment is booked')).toBeFocused();
});

test('says when someone else was faster, and offers the closest times', async ({
  page,
  accounts,
}) => {
  const { id, path, staffIds } = await newSalon(accounts, ['Maren']);
  await open(page, path);
  // With one person there is nothing to choose.
  await expect(group(page, 'Staff')).toHaveCount(0);
  await chooseTime(page, 'Wed', '13:00');
  const date = await shownDate(page, 'Wednesday');
  await button(page, 'Continue').first().click();
  await fillIn(page);
  await accounts.createAppointment({
    ...{ tenantId: id, staffId: staffIds[0] ?? '' },
    ...{ startsAt: moment(date, '13:00'), endsAt: moment(date, '13:45') },
  });
  await button(page, 'Book appointment').click();

  const notice = page.getByRole('alert').filter({ hasText: 'This time was just taken' });
  await expect(notice.getByRole('button')).toHaveText(['12:00', '12:15', '13:45']);
  await expect(tile(page, 'Time', '13:00')).toHaveCount(0);
  await expect(heading(page, 'Choose a service')).toBeFocused();
  await expectAccessible(page);
  await notice.getByRole('button', { name: '13:45' }).click();
  await expect(notice).toHaveCount(0);
  await expect(summary(page)).toContainText('13:45–14:30');
  await button(page, 'Continue').first().click();
  await fillIn(page);
  await button(page, 'Book appointment').click();
  await expect(heading(page, 'Your appointment is booked')).toBeVisible();
});

// The tests have no account at Stripe. Paying itself is checked by hand.
test('a deposit is asked for before booking, and only its page may use Stripe', async ({
  page,
  accounts,
}) => {
  const { id, slug, path, serviceId, change } = await newSalon(accounts);
  await accounts.connectStripe(id);
  const payment = { mode: 'deposit', depositMinor: 2000 };
  await change('PATCH', `/services/${serviceId}`, { ...haircut, payment });
  await open(page, path);
  await chooseTime(page, 'Mon', '09:00');
  await expect(summary(page)).toContainText('Pay now€20');
  await expect(summary(page)).toContainText('At your appointment€65');
  await expect(summary(page)).toContainText('what you paid online is not refunded');
  await button(page, 'Continue').last().click();
  await fillIn(page);
  await button(page, 'Continue to payment').click();
  // Nobody is told that it is booked, and nothing that was typed is lost.
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'The payment cannot start right now.',
  );
  await expect(field(page, 'Name')).toHaveValue('Freja Lund');

  const paymentId = await accounts.releasePayment(id, slug);
  const response = await page.goto(`${path}/pay/${paymentId}`);
  expect(response?.headers()['content-security-policy']).toContain('https://js.stripe.com');
  await expect(heading(page, 'Your time is no longer held')).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Choose a time').click();
  await expect(heading(page, 'Choose a service')).toBeVisible();
  const back = await page.request.get(path);
  expect(back.headers()['content-security-policy']).not.toContain('stripe');
  await page.goto(`${path}/pay/x`);
  await expect(page.getByText('Payment not found')).toBeVisible();
});
