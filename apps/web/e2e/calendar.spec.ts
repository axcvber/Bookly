import { addDays, dateIn, weekdayOf } from '@bookly/shared';
import type { Page } from '@playwright/test';
import {
  chooseOption,
  clickUntil,
  expect,
  expectAccessible,
  field,
  signIn,
  test,
} from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const timezone = 'Europe/Copenhagen';
/** The Tuesday of next week: never today, and one click away in the week. */
const today = dateIn(timezone, new Date());
const tuesday = addDays(today, 9 - weekdayOf(today));

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const column = (page: Page, name: string | RegExp) => page.getByRole('group', { name });
/** Such as Tue 22 December */
const title = (page: Page) => page.getByRole('heading', { level: 2, name: /^\w{3} \d/ });
const view = (page: Page, name: 'Day' | 'Week') =>
  page.getByRole('radiogroup', { name: 'View' }).locator('label').filter({ hasText: name });

/** Maren at 10:00 and Soren at 12:00, in winter an hour later than in UTC. */
async function newBusiness(accounts: Accounts) {
  const owner = await accounts.createUser();
  const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
  const maren = await accounts.createUser();
  await accounts.acceptInvitation(maren, await accounts.invite(owner, id, maren.email, 'staff'));
  const add = async (name: string, email: string | undefined, hour: number) => {
    const { id: staffId } = await accounts.createStaff(owner, id, name, {
      ...(email && { email }),
    });
    const startsAt = moment(tuesday, hour);
    const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
    await accounts.createAppointment({ tenantId: id, staffId, startsAt, endsAt });
    return staffId;
  };
  return {
    ...{ owner, maren },
    marenId: await add('Maren', maren.email, 10),
    sorenId: await add('Soren', undefined, 12),
  };
}

/** At this hour on the clock in Copenhagen. */
function moment(date: string, hour: number): Date {
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', timeZone: timezone });
  for (const offset of [1, 2]) {
    const result = new Date(`${date}T${String(hour - offset).padStart(2, '0')}:00:00Z`);
    if (Number(clock.format(result)) === hour) return result;
  }
  throw new Error('This time does not exist');
}

test('an owner goes through days and weeks, and opens an appointment', async ({
  page,
  accounts,
}) => {
  const { owner, sorenId } = await newBusiness(accounts);
  await page.goto('/login');
  await signIn(page, owner);
  await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(column(page, 'Maren')).toBeVisible();
  await expect(column(page, 'Soren')).toBeVisible();

  // A week is about one person.
  await view(page, 'Week').click();
  await expect(page).toHaveURL(/view=week/);
  await button(page, 'Next week').click();
  await expect(page).toHaveURL(/date=/);
  const [, , day] = tuesday.split('-').map(Number);
  const tuesdays = column(page, `Tue ${day}`);
  await expect(tuesdays.getByRole('button', { name: /^10:00–11:00/ })).toBeVisible();
  await chooseOption(page, 'Staff member', 'Soren');
  await expect(tuesdays.getByRole('button', { name: /^12:00–13:00/ })).toBeVisible();
  await expect(tuesdays.getByRole('button')).toHaveCount(1);
  await expectAccessible(page);

  // The address has it all.
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`staff=${sorenId}`));
  await expect(tuesdays.getByRole('button', { name: /^12:00–13:00/ })).toBeVisible();
  await page.goBack();
  await expect(tuesdays.getByRole('button', { name: /^10:00–11:00/ })).toBeVisible();

  await page.goto(`/app/calendar?date=${tuesday}`);
  await page.waitForLoadState('networkidle');
  const block = column(page, 'Maren').getByRole('button', { name: /^10:00–11:00/ });
  await block.focus();
  await page.keyboard.press('Enter');
  await expect(block).toHaveAttribute('aria-pressed', 'true');
  const panel = page.getByRole('region', { name: 'Appointment' });
  await expect(panel).toContainText('Confirmed');
  await expect(panel).toContainText('10:00–11:00');
  await expect(panel).toContainText('Freja');
  await expect(panel).toContainText('With Maren');
  await expect(panel).toContainText('€85');
  await expectAccessible(page);
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toHaveCount(0);

  // Two quick clicks are two days.
  const before = await title(page).innerText();
  await button(page, 'Previous day').dblclick();
  await expect(page).toHaveURL(
    addDays(tuesday, -2) === today ? '/app/calendar' : new RegExp(addDays(tuesday, -2)),
  );
  await expect(title(page)).not.toHaveText(before);
  await button(page, 'Today').click();
  await expect(page).toHaveURL('/app/calendar');
});

test('staff see only their own appointments', async ({ page, accounts }) => {
  const { maren, sorenId } = await newBusiness(accounts);
  await page.goto(`/login?next=${encodeURIComponent(`/app/calendar?date=${tuesday}`)}`);
  await signIn(page, maren);
  await expect(column(page, 'Maren').getByRole('button', { name: /^10:00–11:00/ })).toBeVisible();
  await expect(page.getByText('Soren')).toHaveCount(0);
  await expect(field(page, 'Staff member')).toHaveCount(0);
  await expectAccessible(page);

  // Asking for someone else shows their own week.
  await page.goto(`/app/calendar?view=week&date=${tuesday}&staff=${sorenId}`);
  await expect(page.getByRole('button', { name: /^10:00–11:00/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^12:00–13:00/ })).toHaveCount(0);
});

const picker = (page: Page) => page.getByRole('dialog', { name: 'New appointment' });

test('an owner books someone who calls, moves the appointment and cancels it', async ({
  page,
  accounts,
}) => {
  const owner = await accounts.createUser();
  const { id } = await accounts.createBusiness(owner, 'Atelier Nord');
  const { id: serviceId } = await accounts.createService(owner, id, 'Haircut');
  for (const name of ['Maren', 'Soren']) {
    await accounts.createStaff(owner, id, name, { serviceIds: [serviceId] });
  }
  await page.goto(`/login?next=${encodeURIComponent(`/app/calendar?date=${tuesday}`)}`);
  await signIn(page, owner);
  await expect(column(page, 'Maren')).toBeVisible();
  await page.waitForLoadState('networkidle');

  // By phone, at a free time.
  const form = picker(page);
  await clickUntil(button(page, 'New appointment'), form);
  await form.locator('label').filter({ hasText: '10:15' }).click();
  await expect(field(page, 'Time')).toHaveValue('10:15');
  await field(page, 'Customer').fill('Signe Hald');
  await field(page, 'Phone (optional)').fill('+45 28 41 90 12');
  await expectAccessible(page);
  await form.getByRole('button', { name: 'Book appointment' }).click();
  await expect(form).toHaveCount(0);
  const panel = page.getByRole('region', { name: 'Appointment' });
  await expect(panel).toContainText('Signe Hald');
  await expect(column(page, 'Maren').getByRole('button', { name: /^10:15–11:00/ })).toBeVisible();

  // Not for a time that is over.
  await button(page, 'New appointment').click();
  await form.getByLabel('Day', { exact: true }).click();
  await page.getByRole('dialog', { name: 'Day' }).locator(`[data-day="${today}"] button`).click();
  await field(page, 'Time').fill('00:00');
  // Someone new without a suggestion: the rest of the form stays reachable.
  await field(page, 'Customer').fill('Nobody Yet');
  await form.getByRole('button', { name: 'Book appointment' }).click();
  // Unless the test runs at midnight.
  await expect(form.getByText('This time is already over.')).toBeVisible();
  await expect(field(page, 'Time')).toBeFocused();
  await form.getByRole('button', { name: 'Cancel' }).click();
  await expect(form).toHaveCount(0);

  // Again, found by phone number, in the evening when nobody works.
  await button(page, 'New appointment').click();
  await chooseOption(page, 'With', 'Soren');
  await field(page, 'Time').fill('19:00');
  await field(page, 'Customer').pressSequentially('2841');
  await expect(page.getByRole('option', { name: /Signe Hald/ })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(form.getByRole('button', { name: 'Change' })).toBeFocused();
  await form.getByRole('button', { name: 'Book appointment' }).click();
  const question = page.getByRole('dialog', { name: 'Outside the working time' });
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Go back' }).click();
  await expect(question).toHaveCount(0);
  await expect(field(page, 'Time')).toHaveValue('19:00');
  await form.getByRole('button', { name: 'Book appointment' }).click();
  await question.getByRole('button', { name: 'Book anyway' }).click();
  await expect(form).toHaveCount(0);
  await expect(panel).toContainText('19:00–19:45');
  await expect(panel).toContainText('With Soren');

  // Onto the first one, and then to a free time of the other person.
  await panel.getByRole('button', { name: 'Reschedule' }).click();
  const move = page.getByRole('dialog', { name: 'Move appointment' });
  await expect(move).toContainText('19:00–19:45, with Soren');
  await chooseOption(page, 'With', 'Maren');
  await field(page, 'Time').fill('10:30');
  await move.getByRole('button', { name: 'Move appointment' }).click();
  await expect(move.getByText('is in the way')).toBeVisible();
  await expect(field(page, 'Time')).toBeFocused();
  await field(page, 'Time').fill('11:00');
  await move.getByRole('button', { name: 'Move appointment' }).click();
  await expect(move).toHaveCount(0);
  await expect(panel).toContainText('11:00–11:45');
  await expect(panel).toContainText('With Maren');

  await expect(panel.getByRole('button', { name: 'Mark no-show' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Cancel appointment' }).click();
  const cancel = page.getByRole('dialog', { name: 'Cancel this appointment?' });
  await cancel.getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(cancel).toHaveCount(0);
  await expect(panel).toContainText('Cancelled');
  await expect(panel.getByRole('button', { name: 'Reschedule' })).toHaveCount(0);
});

test('staff mark a no-show, and take it back', async ({ page, accounts }) => {
  const owner = await accounts.createUser();
  const { id: tenantId } = await accounts.createBusiness(owner, 'Atelier Nord');
  const maren = await accounts.createUser();
  const path = await accounts.invite(owner, tenantId, maren.email, 'staff');
  await accounts.acceptInvitation(maren, path);
  const { id: staffId } = await accounts.createStaff(owner, tenantId, 'Maren', {
    email: maren.email,
  });
  // Yesterday, whatever time it is now.
  const yesterday = addDays(today, -1);
  const startsAt = moment(yesterday, 10);
  const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
  const status = 'completed';
  await accounts.createAppointment({ tenantId, staffId, status, startsAt, endsAt });

  await page.goto(`/login?next=${encodeURIComponent(`/app/calendar?date=${yesterday}`)}`);
  await signIn(page, maren);
  const block = column(page, 'Maren').getByRole('button', { name: /^10:00–11:00/ });
  await expect(block).toBeVisible();
  await page.waitForLoadState('networkidle');
  await block.click();
  const panel = page.getByRole('region', { name: 'Appointment' });
  await panel.getByRole('button', { name: 'Mark no-show' }).click();
  await expect(block).toContainText('No-show');
  await panel.getByRole('button', { name: 'Undo no-show' }).click();
  await expect(block).toContainText('Completed');
});

test('an open calendar shows what a customer books meanwhile', async ({ page, accounts }) => {
  const owner = await accounts.createUser();
  const { id, slug } = await accounts.createBusiness(owner, 'Atelier Nord');
  const { id: serviceId } = await accounts.createService(owner, id, 'Haircut');
  await accounts.createStaff(owner, id, 'Maren', { serviceIds: [serviceId] });
  await accounts.publish(owner, id);
  const listening = page.waitForEvent('websocket');
  await page.goto(`/login?next=${encodeURIComponent(`/app/calendar?date=${tuesday}`)}`);
  await signIn(page, owner);
  await expect(column(page, 'Maren')).toBeVisible();
  const socket = await listening;
  // The answer to joining the channel.
  await socket.waitForEvent('framereceived', ({ payload }) => String(payload).includes('"ok"'));
  await page.waitForLoadState('networkidle');

  // Typed meanwhile, and still there afterwards.
  await clickUntil(button(page, 'New appointment'), picker(page));
  await field(page, 'Customer').fill('Signe Hald');

  // On another device.
  const customer = await page.context().browser()?.newContext();
  const booking = await customer?.newPage();
  if (!booking) throw new Error('There is no browser');
  await booking.goto(`/b/${slug}`);
  await booking.waitForLoadState('networkidle');
  const day = booking.locator(`label:has(input[value="${tuesday}"])`);
  await expect(booking.getByRole('radiogroup', { name: 'Time', exact: true })).toBeVisible();
  // At the weekend it opens in this week already.
  if ((await day.count()) === 0) await button(booking, 'Next week').click();
  await day.click();
  await booking.locator('label').filter({ hasText: '10:15' }).click();
  await booking
    .getByRole('region', { name: 'Booking summary' })
    .getByRole('button', { name: 'Continue' })
    .click();
  await field(booking, 'Name').fill('Freja Lund');
  await field(booking, 'Email').fill('freja@bookly.test');
  await button(booking, 'Book appointment').click();
  await expect(booking.getByText('Your appointment is booked')).toBeVisible();

  const block = page.locator('button', { hasText: 'Freja Lund' });
  await expect(block).toBeAttached();
  await expect(field(page, 'Customer')).toHaveValue('Signe Hald');
  await customer?.close();
});
