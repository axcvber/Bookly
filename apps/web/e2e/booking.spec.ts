import type { Page } from '@playwright/test';
import { addDays, dateIn, weekdayOf } from '@bookly/shared';
import { clickUntil, expect, expectAccessible, field, test } from './accounts';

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

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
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
  if (isPhone(page)) {
    await expect(bar).toContainText('13:15');
    await expectAccessible(page);
    await bar.getByRole('button', { name: 'Continue' }).click();
  } else {
    await expect(bar).toHaveCount(0);
    await button(page, 'Continue').click();
  }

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
  await field(page, 'Email').fill('freja@bookly.test');
  await button(page, 'Book appointment').click();

  await expect(heading(page, 'Your appointment is booked')).toBeFocused();
  await expect(summary(page)).toContainText('13:15–14:00');
  await expect(summary(page)).toContainText('Soren');
  await expect(page).toHaveURL(path);
  await expect(page.getByLabel('Your link')).toHaveValue(
    /^http:\/\/localhost:3100\/manage\/[\w-]{43}$/,
  );
  await expect(page.getByRole('link', { name: 'Manage appointment' })).toBeVisible();
  await expectAccessible(page);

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

test('nobody is booked for a price they did not see', async ({ page, accounts }) => {
  const { path, change, serviceId } = await newSalon(accounts);
  await open(page, path);
  await chooseTime(page, 'Thu', '10:00');
  await button(page, 'Continue').first().click();
  await fillIn(page);
  await change('PATCH', `/services/${serviceId}`, { ...haircut, priceMinor: 9500 });
  await button(page, 'Book appointment').click();
  await expect(page.getByText('The price has changed.')).toBeVisible();
  await expect(summary(page)).toContainText('€95');
  await expect(field(page, 'Name')).toHaveValue('Freja Lund');
  await button(page, 'Book appointment').click();
  await expect(heading(page, 'Your appointment is booked')).toBeVisible();
  await expect(summary(page)).toContainText('€95');
});

test('Back keeps the choice, and a double click books once', async ({ page, accounts }) => {
  const { path } = await newSalon(accounts);
  await open(page, path);
  await tile(page, 'Staff', 'Maren').click();
  await chooseTime(page, 'Fri', '11:30');
  await button(page, 'Continue').first().click();
  await expect(heading(page, 'Your details')).toBeFocused();
  await page.goBack();
  await expect(tile(page, 'Time', '11:30').getByRole('radio')).toBeChecked();
  await expect(tile(page, 'Staff', 'Maren').getByRole('radio')).toBeChecked();
  await button(page, 'Continue').first().click();
  await button(page, 'Back').click();
  await expect(summary(page)).toContainText('11:30–12:15');
  await button(page, 'Continue').first().click();
  await fillIn(page);
  await button(page, 'Book appointment').dblclick();
  await expect(heading(page, 'Your appointment is booked')).toBeVisible();

  // Without a choice, the address of the form leads to the start.
  await page.goto(`${path}?step=details`);
  await expect(heading(page, 'Choose a service')).toBeVisible();
});

test('finds the next free day when there is nothing for weeks', async ({ page, accounts }) => {
  const { path, change, staffIds } = await newSalon(accounts, ['Maren']);
  const today = dateIn(timezone, new Date());
  const nextMonday = addDays(today, 8 - weekdayOf(today));
  const back = addDays(nextMonday, 21);
  await change('POST', `/staff/${staffIds[0]}/time-off`, {
    ...{ startsOn: today, endsOn: addDays(back, -1), startMin: null, endMin: null, reason: null },
  });
  await open(page, path);
  // It opens there by itself.
  await expect(group(page, 'Day').locator(`input[value="${back}"]`)).toBeChecked();
  await expect(tile(page, 'Time', '09:00')).toBeVisible();
  await button(page, 'Previous week').click();
  await expect(page.getByText('No free times this week')).toBeVisible();
  await expect(group(page, 'Day').getByRole('radio', { disabled: false })).toHaveCount(0);
  await expectAccessible(page);
  await button(page, /^Go to Mon/).click();
  await expect(group(page, 'Day').locator(`input[value="${back}"]`)).toBeChecked();

  // A day of the calendar.
  await clickUntil(button(page, 'Pick a date'), page.getByRole('dialog', { name: 'Pick a date' }));
  const day = page.getByRole('dialog').locator('button:not([disabled])', { hasText: /^\d+$/ });
  await day.first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(group(page, 'Day')).toBeVisible();
});

test('says so when nothing can be booked, or the address is wrong', async ({ page, accounts }) => {
  const { path } = await newSalon(accounts, []);
  await open(page, path);
  await expect(page.getByText('You cannot book Atelier Nord online at the moment.')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/b/no-such-business');
  await expect(page.getByText('There is no booking page at this address.')).toBeVisible();
  await expect(page.getByText('your role')).toHaveCount(0);
});

test('nothing jumps while the times of someone else load', async ({ page, accounts }) => {
  const { path } = await newSalon(accounts);
  await open(page, path);
  await chooseTime(page, 'Wed', '10:00');
  const date = await shownDate(page, 'Wednesday');
  // Not the radio group itself, which is hidden from screen readers in the meantime.
  const times = page.locator('[aria-label="Time"]');
  /** Within the page, because the browser scrolls to what is clicked. */
  const place = () =>
    times.evaluate((element) => {
      const { top, height } = element.getBoundingClientRect();
      return { top: Math.round(top + window.scrollY), height: Math.round(height) };
    });
  const before = await place();

  let release = () => {};
  const isReleased = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/times?*', async (route) => {
    await isReleased;
    await route.continue();
  });
  await tile(page, 'Staff', 'Soren').click();
  await expect(times).toHaveAttribute('inert', '');
  await expect(page.getByTestId('loading-times')).toHaveCount(0);
  expect(await place()).toEqual(before);
  release();
  await expect(times).not.toHaveAttribute('inert', '');
  // To compare people, the day stays the same.
  await expect(group(page, 'Day').locator(`input[value="${date}"]`)).toBeChecked();
  expect(await place()).toEqual(before);
});

test('free times that cannot be loaded can be tried again', async ({ page, accounts }) => {
  const { path } = await newSalon(accounts);
  await page.route('**/times?*', (route) => route.fulfill({ status: 503, json: {} }));
  await open(page, path);
  await expect(page.getByText('The free times could not be loaded')).toBeVisible();
  await page.unroute('**/times?*');
  await button(page, 'Try again').click();
  await expect(group(page, 'Time')).toBeVisible();
});

test.describe('for a visitor in Tokyo', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('times are those of the business, and it says so', async ({ page, accounts }) => {
    const { path, change } = await newSalon(accounts, ['Maren']);
    await change('PATCH', '/profile', {
      ...{ name: 'Atelier Nord', slug: path.split('/').at(-1), timezone, currency: 'EUR' },
      ...{ accentColor: '#ffd400', address: 'Bredgade 42', phone: '+45 1234', contactEmail: '' },
    });
    await open(page, path);
    await expect(page.getByText('(Europe/Copenhagen), not where you are')).toBeVisible();
    await chooseTime(page, 'Mon', '09:00');
    await expect(summary(page)).toContainText('09:00–09:45');
    await expect(summary(page)).toContainText('Mon');
    // Also readable with a light accent colour.
    await expectAccessible(page);
    await button(page, 'Continue').first().click();
    await fillIn(page);
    await button(page, 'Book appointment').click();
    await expect(summary(page)).toContainText('09:00–09:45');
    await expect(page.getByRole('link', { name: '+45 1234' })).toHaveAttribute(
      'href',
      'tel:+451234',
    );
    await expectAccessible(page);
  });
});
