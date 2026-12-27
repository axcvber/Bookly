import type { Page } from '@playwright/test';
import { addDays, dateIn, weekdayOf } from '@bookly/shared';
import { expect, expectAccessible, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const API = 'http://localhost:3101';
const timezone = 'Europe/Copenhagen';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const group = (page: Page, name: string) => page.getByRole('radiogroup', { name, exact: true });
/** What people click: the radio button itself is hidden. */
const tile = (page: Page, name: string, choice: string) =>
  group(page, name).locator('label').filter({ hasText: choice });
const summary = (page: Page) => page.getByRole('region', { name: 'Booking summary' });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;

/** The Tuesday of the week after the next one. */
const today = dateIn(timezone, new Date());
const tuesday = addDays(today, 16 - weekdayOf(today));

/** At this time on the clock in Copenhagen. */
function moment(date: string, time: string): Date {
  for (const offset of ['+01:00', '+02:00']) {
    const result = new Date(`${date}T${time}:00${offset}`);
    const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone: timezone });
    if (clock.format(result) === time) return result;
  }
  throw new Error('This time does not exist');
}

/** The next day from Monday to Friday, at most three days away. */
const nextWorkday = [1, 2, 3]
  .map((days) => addDays(today, days))
  .find((date) => weekdayOf(date) < 6)!;

/** Booked with Maren at 10:00 to 10:45. */
async function book(accounts: Accounts, { date = tuesday, freeCancellationMin = 1440 } = {}) {
  const owner = await accounts.createUser();
  const { id, slug } = await accounts.createBusiness(owner, 'Atelier Nord');
  const { id: serviceId } = await accounts.createService(owner, id, 'Haircut');
  const change = (method: string, path: string, body?: object) =>
    accounts.change(owner, id, method, path, body);
  await change('PUT', '/policies', {
    ...{ slotIntervalMin: 15, minNoticeMin: 0, maxDaysAhead: 60 },
    ...{ freeCancellationMin, customersCanReschedule: true },
  });
  await change('PATCH', '/profile', {
    ...{ name: 'Atelier Nord', slug, timezone, currency: 'EUR', accentColor: null },
    ...{ address: 'Bredgade 42', phone: '+45 1234', contactEmail: '' },
  });
  const staffIds: string[] = [];
  for (const name of ['Maren', 'Soren']) {
    staffIds.push((await accounts.createStaff(owner, id, name, { serviceIds: [serviceId] })).id);
  }
  await accounts.publish(owner, id);
  const response = await fetch(`${API}/public/businesses/${slug}/appointments`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      ...{ serviceId, staffId: staffIds[0], startsAt: moment(date, '10:00').toISOString() },
      customer: { name: 'Freja Lund', email: 'freja@bookly.test', phone: null },
      price: { minor: 8500, currency: 'EUR' },
      idempotencyKey: crypto.randomUUID(),
    }),
  });
  expect(response.status).toBe(201);
  const { manageToken } = (await response.json()) as { manageToken: string };
  return { id, slug, staffIds, change, path: `/manage/${manageToken}` };
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(heading(page, 'Atelier Nord')).toBeVisible();
  // Until React is ready, clicks do nothing.
  await page.waitForLoadState('networkidle');
}

test('an appointment can be moved to someone else, and then cancelled', async ({
  page,
  accounts,
}) => {
  const { path, slug } = await book(accounts);
  await open(page, path);
  await expect(page).toHaveTitle('Your appointment – Bookly');
  await expect(heading(page, 'Your appointment')).toBeVisible();
  await expect(summary(page)).toContainText('10:00–10:45');
  await expect(summary(page)).toContainText('Maren');
  await expect(summary(page)).toContainText('Free cancellation until Mon');
  await expect(page.getByText('Freja')).toHaveCount(0);
  await expectAccessible(page);

  await button(page, 'Move appointment').click();
  await expect(heading(page, 'Move your appointment')).toBeFocused();
  await expect(tile(page, 'Staff', 'Maren').getByRole('radio')).toBeChecked();
  // It opens in the week of the appointment, without the time that it has now.
  await tile(page, 'Day', 'Tue').click();
  await expect(tile(page, 'Time', '10:15')).toBeVisible();
  await expect(tile(page, 'Time', '10:00')).toHaveCount(0);
  await expect(button(page, 'Move appointment')).toBeDisabled();
  await tile(page, 'Staff', 'Soren').click();
  await tile(page, 'Day', 'Thu').click();
  // Early, so that on a phone the button of the summary is out of view for sure.
  await tile(page, 'Time', '09:30').click();
  await expect(summary(page)).toContainText('09:30–10:15');
  await expect(summary(page)).toContainText('Soren');
  await expect(summary(page)).toContainText(/Until now: Tue .*, 10:00, with Maren/);
  if (isPhone(page)) {
    await expect(page.getByRole('group', { name: 'Your choice' })).toContainText('With Soren');
    await expectAccessible(page);
    await button(page, 'Continue').click();
  }
  await expectAccessible(page);
  await button(page, 'Move appointment').click();

  await expect(page.getByText('Your appointment was moved')).toBeVisible();
  await expect(heading(page, 'Your appointment')).toBeFocused();
  await expect(summary(page)).toContainText('09:30–10:15');
  await expect(summary(page)).toContainText('Soren');
  await expect(page).toHaveURL(path);

  await button(page, 'Cancel appointment').click();
  const question = page.getByRole('dialog', { name: 'Cancel this appointment?' });
  await expect(question).toContainText(/Haircut on Thu .*, 09:30\. Cancelling is free\./);
  await expectAccessible(page);
  await question.getByRole('button', { name: 'Keep it' }).click();
  await expect(question).toHaveCount(0);
  await button(page, 'Cancel appointment').click();
  await question.getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(heading(page, 'Your appointment is cancelled')).toBeFocused();
  await expect(page.getByText('Your appointment was moved')).toHaveCount(0);
  await expect(summary(page)).not.toContainText('€85');
  await expect(button(page, 'Move appointment')).toHaveCount(0);
  await expect(button(page, 'Cancel appointment')).toHaveCount(0);
  await expectAccessible(page);
  await page.reload();
  await expect(heading(page, 'Your appointment is cancelled')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Book again' })).toHaveAttribute(
    'href',
    `/b/${slug}`,
  );
});

test('says when the new time was just taken, and keeps the old one', async ({ page, accounts }) => {
  const { path, id, staffIds } = await book(accounts);
  await open(page, path);
  await button(page, 'Move appointment').click();
  await tile(page, 'Day', 'Wed').click();
  await tile(page, 'Time', '13:00').click();
  const date = addDays(tuesday, 1);
  await accounts.createAppointment({
    ...{ tenantId: id, staffId: staffIds[0] ?? '' },
    ...{ startsAt: moment(date, '13:00'), endsAt: moment(date, '13:45') },
  });
  await button(page, 'Move appointment').click();
  const notice = page.getByRole('alert').filter({ hasText: 'This time was just taken' });
  await expect(notice.getByRole('button')).toHaveText(['12:00', '12:15', '13:45']);
  await expect(heading(page, 'Move your appointment')).toBeFocused();
  await expectAccessible(page);
  await notice.getByRole('button', { name: '13:45' }).click();
  await expect(summary(page)).toContainText('13:45–14:30');
  await button(page, 'Move appointment').click();
  await expect(page.getByText('Your appointment was moved')).toBeVisible();
  await expect(summary(page)).toContainText('13:45–14:30');
});

test('says what is no longer possible', async ({ page, accounts }) => {
  // A week before, so it is too late already.
  const { path } = await book(accounts, { date: nextWorkday, freeCancellationMin: 10080 });
  await open(page, `${path}?step=move`);
  await expect(heading(page, 'Your appointment')).toBeVisible();
  await expect(button(page, 'Move appointment')).toHaveCount(0);
  await expect(summary(page)).toContainText('Free cancellation ended on');
  await expect(summary(page)).toContainText('To move your appointment, please contact us.');
  await expect(page.getByRole('link', { name: '+45 1234' })).toBeVisible();
  await button(page, 'Cancel appointment').click();
  await expect(page.getByRole('dialog')).toContainText('the business may ask you to pay');
});

test('a page that is old says so instead of moving a cancelled appointment', async ({
  page,
  accounts,
}) => {
  const { path } = await book(accounts);
  await open(page, path);
  await button(page, 'Move appointment').click();
  await tile(page, 'Day', 'Wed').click();
  await tile(page, 'Time', '13:00').click();
  const token = path.split('/').at(-1);
  await fetch(`${API}/public/appointments/${token}/cancel`, { method: 'POST' });
  await button(page, 'Move appointment').click();
  await expect(heading(page, 'Your appointment is cancelled')).toBeVisible();
});

test('still offers others when the person has left', async ({ page, accounts }) => {
  const { path, change, staffIds } = await book(accounts);
  await change('POST', `/staff/${staffIds[0]}/archive`);
  await open(page, path);
  await button(page, 'Move appointment').click();
  await expect(group(page, 'Staff')).toHaveCount(0);
  await expect(summary(page)).toContainText('Soren');
  await tile(page, 'Day', 'Tue').click();
  await tile(page, 'Time', '10:00').click();
  await button(page, 'Move appointment').click();
  await expect(page.getByText('Your appointment was moved')).toBeVisible();
  await expect(summary(page)).toContainText('Soren');
});

test('works with the keyboard only, and Back leaves the choice', async ({ page, accounts }) => {
  const { path } = await book(accounts);
  await open(page, path);
  const focusOn = async (name: string, role: 'radio' | 'button') => {
    const target = page.getByRole(role, { name, exact: true }).first();
    await expect(target).toBeAttached();
    for (let step = 0; step < 30; step++) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`The keyboard does not reach ${name}`);
  };
  await focusOn('Move appointment', 'button');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Move your appointment')).toBeFocused();
  await page.goBack();
  await expect(heading(page, 'Your appointment')).toBeFocused();
  await focusOn('Move appointment', 'button');
  await page.keyboard.press('Enter');
  const first = await group(page, 'Time').locator('label').first().innerText();
  await focusOn(first, 'radio');
  await page.keyboard.press('Space');
  await expect(summary(page)).toContainText(first);
  await focusOn('Move appointment', 'button');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Your appointment')).toBeFocused();
  await expect(summary(page)).toContainText(first);
});

test('a wrong link says so, and secrets do not leave with a click', async ({ page, accounts }) => {
  const { path } = await book(accounts);
  await page.goto(path);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'same-origin');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await page.goto(`${path.slice(0, -1)}`);
  await expect(page.getByText('This link does not lead to an appointment.')).toBeVisible();
  await expectAccessible(page);
});
