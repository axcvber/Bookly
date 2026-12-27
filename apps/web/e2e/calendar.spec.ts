import { addDays, dateIn, weekdayOf } from '@bookly/shared';
import type { Page } from '@playwright/test';
import { expect, expectAccessible, field, signIn, test } from './accounts';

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
  await field(page, 'Staff member').selectOption('Soren');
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
