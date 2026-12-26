import type { Browser, BrowserContextOptions, Locator, Page } from '@playwright/test';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const time = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const saveBar = (page: Page) => page.getByRole('group', { name: 'Unsaved changes' });
/** What people click: the input itself is hidden. */
const choose = (page: Page, name: string) =>
  dialog(page).locator('label').filter({ hasText: name }).click();
/** The month after the next one: never over, and only two clicks away. */
const month = new Date(new Date().getFullYear(), new Date().getMonth() + 2);
const monthName = month.toLocaleString('en-GB', { month: 'long' });
const dayOfMonth = (day: number) => new Date(month.getFullYear(), month.getMonth(), day);

const calendar = (page: Page, label: string) =>
  page.getByRole('dialog', { name: label, exact: true });

/** Chooses a day like people do, going through the months. */
async function pick(page: Page, label: string, date: Date) {
  await field(page, label).click();
  const open = calendar(page, label);
  const target = date.getFullYear() * 12 + date.getMonth();
  for (;;) {
    const shown = new Date(`1 ${await open.getByRole('status').textContent()}`);
    const distance = target - (shown.getFullYear() * 12 + shown.getMonth());
    if (distance === 0) break;
    await open
      .getByRole('button', { name: distance > 0 ? /next month/i : /previous month/i })
      .click();
  }
  await dayIn(open, date).click();
  await expect(open).toHaveCount(0);
}
const dayIn = (open: Locator, date: Date) =>
  open
    .getByRole('gridcell')
    .and(
      open.locator(
        `[data-day="${[date.getFullYear(), date.getMonth() + 1, date.getDate()]
          .map((part) => String(part).padStart(2, '0'))
          .join('-')}"]`,
      ),
    )
    .getByRole('button');

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

async function setUp(accounts: Accounts) {
  const owner = await accounts.createUser();
  const business = await accounts.createBusiness(owner, 'Atelier Nord');
  return { owner, business };
}

async function openPerson(page: Page, accounts: Accounts) {
  const { owner, business } = await setUp(accounts);
  const { id } = await accounts.createStaff(owner, business.id, 'Maren');
  await page.goto(`/login?next=/app/staff/${id}`);
  await signIn(page, owner);
  await expect(page.getByRole('heading', { name: 'Maren' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  return { businessId: business.id, staffId: id };
}

test('weekly hours can be changed, with breaks', async ({ page, accounts }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPerson(page, accounts);
  await expect(time(page, 'Monday, start')).toHaveValue('09:00');
  await expect(time(page, 'Friday, end')).toHaveValue('17:00');
  await expect(page.getByRole('switch', { name: 'Works on Sunday' })).not.toBeChecked();
  await expect(saveBar(page)).toHaveCount(0);

  await time(page, 'Monday, end').fill('18:00');
  await expect(saveBar(page)).toBeInViewport();
  await button(page, 'Add break on Monday').click();
  await expect(time(page, 'Break 1 on Monday, start')).toBeFocused();
  await time(page, 'Break 1 on Monday, start').fill('13:30');
  await time(page, 'Break 1 on Monday, end').fill('13:00');
  const week = panel(page, 'Weekly hours');
  await expect(week.getByRole('alert')).toHaveText(
    'Break ends before it starts. Set an end time after 13:30.',
  );
  await expect(button(page, 'Save')).toBeDisabled();
  await expectAccessible(page);
  await noOverflow(page);

  await time(page, 'Break 1 on Monday, end').fill('14:15');
  await expect(week.getByRole('alert')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Works on Tuesday' }).click();
  await page.getByRole('switch', { name: 'Works on Sunday' }).click();
  await time(page, 'Sunday, start').fill('20:00');
  await time(page, 'Sunday, end').fill('00:00');
  // The scale now goes on until midnight.
  await expect(week).toContainText('00:00');
  await expect(week).toContainText('36 h 15 min a week');
  await button(page, 'Save').click();
  await expect(saveBar(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Weekly hours' })).toBeFocused();
  await expect(page.getByText('Weekly hours saved')).toBeAttached();

  await page.reload();
  await expect(time(page, 'Monday, end')).toHaveValue('18:00');
  await page.waitForLoadState('networkidle');
  await button(page, 'Breaks 1 on Monday').click();
  await expect(time(page, 'Break 1 on Monday, start')).toHaveValue('13:30');
  await expect(time(page, 'Break 1 on Monday, end')).toHaveValue('14:15');
  await expect(page.getByRole('switch', { name: 'Works on Tuesday' })).not.toBeChecked();
  await expect(time(page, 'Sunday, end')).toHaveValue('00:00');
});

test('unsaved hours can be discarded, and closing the page asks first', async ({
  page,
  accounts,
}) => {
  await openPerson(page, accounts);
  await time(page, 'Monday, start').fill('10:00');
  await expect(saveBar(page)).toBeVisible();
  const asked = page.waitForEvent('dialog');
  // Not page.reload(), which waits for a page that never comes.
  await page.evaluate(() => void setTimeout(() => location.reload()));
  const question = await asked;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();

  await expect(time(page, 'Monday, start')).toHaveValue('10:00');
  await button(page, 'Discard').click();
  await expect(time(page, 'Monday, start')).toHaveValue('09:00');
  await expect(saveBar(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Weekly hours' })).toBeFocused();
  // Changing it back by hand is no change either.
  await time(page, 'Monday, start').fill('10:00');
  await time(page, 'Monday, start').fill('09:00');
  await expect(saveBar(page)).toHaveCount(0);
});

test('someone without hours is easy to spot', async ({ page, accounts }) => {
  await openPerson(page, accounts);
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
    await page.getByRole('switch', { name: `Works on ${day}` }).click();
  }
  await button(page, 'Save').click();
  await expect(saveBar(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'All staff' }).click();
  await expect(page.getByText('No working hours')).toBeVisible();
});

test('one day can have other hours', async ({ page, accounts }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPerson(page, accounts);
  const list = panel(page, 'Date overrides');
  await clickUntil(button(page, 'Add override'), dialog(page));
  const save = dialog(page).getByRole('button', { name: 'Add override' });
  await save.click();
  await expect(page.getByText('Choose today or a later day.')).toBeVisible();
  await expect(field(page, 'Day')).toBeFocused();
  await pick(page, 'Day', dayOfMonth(24));
  await time(page, 'Hours, end').fill('08:00');
  await save.click();
  await expect(dialog(page)).toContainText('Work ends before it starts.');
  await expect(time(page, 'Hours, start')).toBeFocused();
  await expectAccessible(page);
  await time(page, 'Hours, end').fill('13:00');
  await save.click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, 'Add override')).toBeFocused();
  const day = new RegExp(`24 ${monthName}`);
  await expect(list.getByRole('listitem')).toContainText(day);
  await expect(list.getByRole('listitem')).toContainText('09:00–13:00');

  // The same day again.
  await button(page, 'Add override').click();
  await pick(page, 'Day', dayOfMonth(24));
  await expect(dialog(page)).toContainText('This day already has an override');
  await choose(page, 'Not working');
  await save.click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list.getByRole('listitem')).toContainText('Not working');

  const edit = list.getByRole('button', { name: /^Edit/ });
  await edit.click();
  await choose(page, 'Other hours');
  await button(page, 'Save').click();
  await expect(list.getByRole('listitem')).toContainText('09:00–17:00');
  await expect(edit).toBeFocused();
  await noOverflow(page);

  await list.getByRole('button', { name: /^Remove/ }).click();
  await dialog(page).getByRole('button', { name: 'Remove' }).click();
  await expect(list).toContainText('No days with other hours than usual.');
  await expect(page.getByRole('heading', { name: 'Date overrides' })).toBeFocused();
});

test('time off is for days or for some hours', async ({ page, accounts }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPerson(page, accounts);
  const list = panel(page, 'Time off');
  await clickUntil(button(page, 'Add time off'), dialog(page));
  await field(page, 'Reason').fill('Holiday');
  const save = dialog(page).getByRole('button', { name: 'Add time off' });
  await save.click();
  await expect(page.getByText('Choose a day.')).toBeVisible();
  await expect(field(page, 'Reason')).toHaveValue('Holiday');
  await pick(page, 'First day', dayOfMonth(20));
  await expect(field(page, 'Last day')).toContainText(`20 ${monthName}`);
  // Nothing before the first day can be chosen.
  await field(page, 'Last day').click();
  await expect(dayIn(calendar(page, 'Last day'), dayOfMonth(19))).toBeDisabled();
  await expect(dayIn(calendar(page, 'Last day'), dayOfMonth(20))).toBeFocused();
  await expectAccessible(page);
  // Closes only the calendar, and the arrow keys choose another day.
  await page.keyboard.press('Escape');
  await expect(calendar(page, 'Last day')).toHaveCount(0);
  await expect(field(page, 'Last day')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dayIn(calendar(page, 'Last day'), dayOfMonth(20))).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(calendar(page, 'Last day')).toHaveCount(0);
  await expect(field(page, 'Last day')).toContainText(`21 ${monthName}`);
  await pick(page, 'Last day', dayOfMonth(22));
  await save.click();
  await expect(dialog(page)).toHaveCount(0);
  const entry = list.getByRole('listitem');
  await expect(entry).toContainText(`20 – 22 ${monthName}`);
  await expect(entry).toContainText('3 days');
  await expect(entry).toContainText('Holiday');

  await list.getByRole('button', { name: /^Edit/ }).click();
  await choose(page, 'Part of a day');
  await time(page, 'Time off, start').fill('16:00');
  await time(page, 'Time off, end').fill('14:00');
  await button(page, 'Save').click();
  await expect(page.getByText('Choose an end time after the start.')).toBeVisible();
  await time(page, 'Time off, start').fill('13:00');
  await button(page, 'Save').click();
  await expect(entry).toContainText('13:00–14:00');
  await expect(entry).toContainText(`20 ${monthName}`);

  // A day that is over is refused by the server.
  await button(page, 'Add time off').click();
  const past = new Date(Date.now() - 3 * 86_400_000);
  await pick(page, 'First day', past);
  await save.click();
  await expect(dialog(page)).toContainText('This date is already over.');
  await button(page, 'Cancel').click();

  await list.getByRole('button', { name: /^Remove/ }).click();
  await dialog(page).getByRole('button', { name: 'Remove' }).click();
  await expect(list).toContainText('No time off planned.');
});

test('holidays close the whole business', async ({ page, accounts }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPerson(page, accounts);
  await page.getByRole('link', { name: 'All staff' }).click();
  const list = panel(page, 'Business holidays');
  await clickUntil(button(page, 'Add holiday'), dialog(page));
  await pick(page, 'First day', dayOfMonth(25));
  await field(page, 'Name').fill('Christmas');
  await dialog(page).getByRole('button', { name: 'Add holiday' }).click();
  await expect(list.getByRole('listitem')).toContainText('Christmas');
  await expectAccessible(page);
  await noOverflow(page);

  await page.getByRole('link', { name: 'Maren' }).click();
  await expect(list.getByRole('listitem')).toContainText('Christmas');
  await expect(list.getByRole('button')).toHaveCount(0);
});

/** A second person, with their own browser. */
async function openAsStaff(browser: Browser, accounts: Accounts, isConnected = true) {
  const { owner, business } = await setUp(accounts);
  const maren = await accounts.createUser();
  await accounts.acceptInvitation(
    maren,
    await accounts.invite(owner, business.id, maren.email, 'staff'),
  );
  if (isConnected) await accounts.createStaff(owner, business.id, 'Maren', { email: maren.email });
  const context = await browser.newContext(test.info().project.use as BrowserContextOptions);
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login?next=/app/staff');
  await signIn(page, maren);
  await page.waitForLoadState('networkidle');
  return { owner, page, close: () => context.close() };
}

async function requestTimeOff(page: Page, day: Date) {
  await clickUntil(button(page, 'Request time off'), dialog(page));
  await pick(page, 'First day', day);
  await button(page, 'Send request').click();
  await expect(dialog(page)).toHaveCount(0);
}

test('staff ask for time off, and an owner decides', async ({ page, browser, accounts }) => {
  const { owner, page: hers, close } = await openAsStaff(browser, accounts);
  await expect(hers.getByRole('heading', { name: 'Schedule of Maren' })).toBeVisible();
  await expect(panel(hers, 'Weekly hours').getByRole('listitem').first()).toContainText(
    '09:00–17:00',
  );
  await expect(button(hers, 'Add override')).toHaveCount(0);
  for (const day of [11, 12, 13]) await requestTimeOff(hers, dayOfMonth(day));
  const entries = panel(hers, 'Time off').getByRole('listitem');
  await expect(entries.filter({ hasText: 'Waiting' })).toHaveCount(3);
  await expectAccessible(hers);
  await noOverflow(hers);

  await hers.getByRole('button', { name: /^Withdraw .* 13 / }).click();
  await dialog(hers).getByRole('button', { name: 'Withdraw' }).click();
  await expect(entries).toHaveCount(2);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login?next=/app/staff');
  await signIn(page, owner);
  const requests = panel(page, 'Time off requests');
  await expect(requests.getByRole('listitem')).toHaveCount(2);
  await page.waitForLoadState('networkidle');
  await expectAccessible(page);
  await noOverflow(page);
  await requests.getByRole('button', { name: /^Approve Maren, .* 11 / }).click();
  await expect(requests.getByRole('listitem')).toHaveCount(1);
  await requests.getByRole('button', { name: /^Decline Maren, .* 12 / }).click();
  await expect(requests).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Staff', exact: true })).toBeFocused();

  await hers.reload();
  await expect(entries.filter({ hasText: `11 ${monthName}` })).toContainText('Approved');
  await expect(entries.filter({ hasText: `12 ${monthName}` })).toContainText('Declined');
  await expect(entries.filter({ hasText: `11 ${monthName}` }).getByRole('button')).toHaveCount(0);
  await close();
});

test('staff without a profile are told what to do', async ({ browser, accounts }) => {
  const { page, close } = await openAsStaff(browser, accounts, false);
  await expect(page.getByText('No schedule yet')).toBeVisible();
  await expect(page.getByText('Ask an owner or admin')).toBeVisible();
  await close();
});

test('a change that leaves appointments outside asks first', async ({ page, accounts }) => {
  const { businessId: tenantId, staffId } = await openPerson(page, accounts);
  // The first Wednesday of the month, from 10:00 to 11:00 in Copenhagen in winter or summer.
  const day = [1, 2, 3, 4, 5, 6, 7].map(dayOfMonth).find((date) => date.getDay() === 3)!;
  const at = (hour: number) =>
    new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), hour));
  await accounts.createAppointment({ tenantId, staffId, startsAt: at(9), endsAt: at(10) });

  const warning = page.getByRole('dialog', {
    name: '1 appointment is outside the new working time',
  });
  const goBack = async () => {
    await expect(warning).toContainText('Freja');
    await expect(warning).toContainText('Haircut with Maren');
    await warning.getByRole('button', { name: 'Go back' }).click();
    await expect(warning).toHaveCount(0);
  };
  const saveAnyway = () => warning.getByRole('button', { name: 'Save anyway' }).click();

  // Weekly hours: what was changed stays after going back.
  await time(page, 'Wednesday, start').fill('13:00');
  await button(page, 'Save').click();
  await expect(warning).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(warning).toHaveCount(0);
  await expect(time(page, 'Wednesday, start')).toHaveValue('13:00');
  await expect(saveBar(page)).toBeVisible();
  await button(page, 'Discard').click();

  // Time off: the form stays open, with everything in it.
  const timeOff = panel(page, 'Time off');
  const form = page.getByRole('dialog', { name: 'Add time off' });
  await clickUntil(button(page, 'Add time off').first(), form);
  await pick(page, 'First day', day);
  await field(page, 'Reason').fill('Dentist');
  await form.getByRole('button', { name: 'Add time off' }).click();
  await goBack();
  await expect(field(page, 'Reason')).toHaveValue('Dentist');
  await form.getByRole('button', { name: 'Add time off' }).click();
  await saveAnyway();
  await expect(dialog(page)).toHaveCount(0);
  await expect(timeOff).toContainText('Dentist');

  // It is outside already, so nothing asks again.
  await time(page, 'Wednesday, start').fill('13:00');
  await button(page, 'Save').click();
  await expect(saveBar(page)).toHaveCount(0);
  await expect(warning).toHaveCount(0);
});

test('one day and a request for time off ask as well', async ({ page, accounts }) => {
  const { owner, business } = await setUp(accounts);
  const maren = await accounts.createUser();
  const invitation = await accounts.invite(owner, business.id, maren.email, 'staff');
  await accounts.acceptInvitation(maren, invitation);
  const { id: staffId } = await accounts.createStaff(owner, business.id, 'Maren', {
    email: maren.email,
  });
  const day = dayOfMonth(10);
  const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
  const change = (method: string, path: string, body: object) =>
    accounts.change(owner, business.id, method, path, body);
  await change('PUT', `/staff/${staffId}/overrides/${date}`, {
    shifts: [{ startMin: 0, endMin: 1440 }],
  });
  // At 20:00 or 21:00, which only fits into that one day.
  await accounts.createAppointment({
    ...{ tenantId: business.id, staffId },
    ...{ startsAt: new Date(`${date}T19:00Z`), endsAt: new Date(`${date}T20:00Z`) },
  });
  await accounts.change(maren, business.id, 'POST', `/staff/${staffId}/time-off`, {
    ...{ startsOn: date, endsOn: date, startMin: null, endMin: null, reason: 'Wedding' },
  });

  await page.goto(`/login?next=/app/staff/${staffId}`);
  await signIn(page, owner);
  await expect(page.getByRole('heading', { name: 'Maren' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const warning = page.getByRole('dialog', {
    name: '1 appointment is outside the new working time',
  });

  await panel(page, 'Date overrides')
    .getByRole('button', { name: /^Remove/ })
    .click();
  await button(page, 'Remove').click();
  await expect(warning).toBeVisible();
  await expectAccessible(page);
  await warning.getByRole('button', { name: 'Go back' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(panel(page, 'Date overrides')).toContainText('Other hours');

  const timeOff = panel(page, 'Time off');
  await timeOff.getByRole('button', { name: /^Approve/ }).click();
  await warning.getByRole('button', { name: 'Go back' }).click();
  await expect(warning).toHaveCount(0);
  await timeOff.getByRole('button', { name: /^Approve/ }).click();
  await warning.getByRole('button', { name: 'Save anyway' }).click();
  await expect(warning).toHaveCount(0);
  await expect(timeOff.getByText('Waiting')).toHaveCount(0);
  await expect(timeOff).toContainText('Wedding');
});
