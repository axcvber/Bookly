import { readFile } from 'node:fs/promises';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

test('an owner finds a customer, adds a note, exports the data and erases it', async ({
  page,
  accounts,
}) => {
  const owner = await accounts.createUser();
  const { id: tenantId } = await accounts.createBusiness(owner, 'Atelier Nord');
  const { id: staffId } = await accounts.createStaff(owner, tenantId, 'Maren');
  const startsAt = new Date('2099-06-10T08:00:00Z');
  const endsAt = new Date('2099-06-10T09:00:00Z');
  await accounts.createAppointment({ tenantId, staffId, startsAt, endsAt });
  const email = accounts.newEmail();

  await page.goto(`/login?next=${encodeURIComponent('/app/customers')}`);
  await signIn(page, owner);
  const list = page.getByRole('region', { name: 'All customers' });
  await expect(list).toContainText('Next: Wed 10 June 2099, 10:00');
  await page.waitForLoadState('networkidle');
  await expectAccessible(page);
  await field(page, 'Search').fill('nobody');
  await expect(list).toContainText('Nobody has this name, phone or email.');
  await field(page, 'Search').fill('frej');
  await list.getByRole('link', { name: 'Freja' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Freja' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expectAccessible(page);
  const form = page.getByRole('dialog', { name: 'Edit customer' });
  await clickUntil(page.getByRole('button', { name: 'Edit' }), form);
  await field(page, 'Name').fill('Freja Lund');
  await field(page, 'Email (optional)').fill(email);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Freja Lund' })).toBeVisible();

  const notes = page.getByRole('region', { name: 'Notes' });
  await field(page, 'About this customer').fill('Likes tea');
  await notes.getByRole('button', { name: 'Save notes' }).click();
  await expect(notes.getByRole('status')).toHaveText('Saved');

  const downloading = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export data' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^customer-[\da-f]{8}\.json$/);
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toMatchObject({
    customer: { name: 'Freja Lund', email, notes: 'Likes tea' },
    appointments: [{ service: 'Haircut', startsAt: startsAt.toISOString() }],
  });

  // Not while something is booked. The link leads to the calendar, where it is cancelled.
  await page.getByRole('button', { name: 'Erase customer' }).click();
  const refused = page.getByRole('dialog', { name: 'Freja Lund cannot be erased yet' });
  await expect(refused).toContainText('Wed 10 June 2099, 10:00–11:00');
  await refused.getByRole('button', { name: 'Go back' }).click();
  await page.getByRole('link', { name: 'Wed 10 June 2099, 10:00–11:00' }).click();
  const block = page.getByRole('button', { name: /^10:00–11:00/ });
  const panel = page.getByRole('region', { name: 'Appointment' });
  await expect(async () => {
    if (!(await panel.isVisible())) await block.click({ timeout: 1000 });
    await expect(panel).toBeVisible({ timeout: 1000 });
  }).toPass();
  await panel.getByRole('button', { name: 'Cancel appointment' }).click();
  const cancel = page.getByRole('dialog', { name: 'Cancel this appointment?' });
  await cancel.getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(cancel).toHaveCount(0);
  await expect(panel).toContainText('Cancelled');
  await accounts.sendEmails();

  await panel.getByRole('link', { name: 'See customer' }).click();
  await expect(page.getByText('Nothing is booked.')).toBeVisible();
  const question = page.getByRole('dialog', { name: 'Erase Freja Lund?' });
  await clickUntil(page.getByRole('button', { name: 'Erase customer' }), question);
  await question.getByRole('button', { name: 'Erase for good' }).click();
  await expect(page).toHaveURL('/app/customers');
  await expect(page.getByText('No customers yet')).toBeVisible();

  await page.goto('/app/calendar?date=2099-06-10');
  await expect(page.getByRole('button', { name: /10:00–11:00.*Erased customer/ })).toBeVisible();
  await expect(page.getByText('Freja')).toHaveCount(0);
});
