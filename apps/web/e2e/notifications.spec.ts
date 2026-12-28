import { chooseOption, expect, expectAccessible, field, signIn, test } from './accounts';

test('an owner changes the reminders and deals with an email that was not sent', async ({
  page,
  accounts,
}) => {
  const owner = await accounts.createUser();
  const { id: tenantId } = await accounts.createBusiness(owner, 'Atelier Nord');
  const { id: staffId } = await accounts.createStaff(owner, tenantId, 'Maren');
  const startsAt = new Date('2099-06-10T08:00:00Z');
  const endsAt = new Date('2099-06-10T09:00:00Z');
  const { id } = await accounts.createAppointment({ tenantId, staffId, startsAt, endsAt });
  await accounts.createFailedEmail(tenantId, id);

  await page.goto('/login');
  await signIn(page, owner);
  await expect(page.getByText('An email could not be sent')).toBeVisible();
  await page.getByRole('link', { name: 'See which' }).click();
  const list = page.getByRole('region', { name: 'Emails not sent' });
  await expect(list).toContainText('Confirmation to Freja');
  await expect(list).toContainText('Haircut with Maren, Wed 10 June 2099, 10:00');
  await expect(list).toContainText('The email address does not work.');
  await page.waitForLoadState('networkidle');
  await expectAccessible(page);

  const reminders = page.getByRole('region', { name: 'Reminders' });
  await expect(field(page, 'Reminder 1')).toHaveText('24 hours before');
  await reminders.getByRole('button', { name: 'Add reminder' }).click();
  await chooseOption(page, 'Reminder 2', '2 hours before');
  await reminders.getByRole('button', { name: 'Save reminders' }).click();
  await expect(reminders.getByRole('status')).toHaveText('Saved');

  await list.getByRole('button', { name: /^Dismiss/ }).click();
  await expect(list).toContainText('Nothing left to do.');
  await expect(list.getByRole('heading')).toBeFocused();

  await page.reload();
  await expect(field(page, 'Reminder 1')).toHaveText('24 hours before');
  await expect(field(page, 'Reminder 2')).toHaveText('2 hours before');
  await expect(list).toHaveCount(0);
});
