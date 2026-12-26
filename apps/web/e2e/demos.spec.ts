import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { loadTestEnv } from '@bookly/db/testing';
import type { Page } from '@playwright/test';
import { expect, field, signIn, test } from './accounts';

/** The same command as on the server. */
async function demo(...args: string[]): Promise<string> {
  loadTestEnv();
  const cli = `${import.meta.dirname}/../../api/dist/demos/cli.js`;
  return (await promisify(execFile)(process.execPath, [cli, ...args])).stdout;
}

const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('a demo can be issued, used and revoked', async ({ page, browser }) => {
  const name = `Test ${randomUUID()}`;
  try {
    const printed = await demo('issue', name, '--days', '3');
    const login = (role: string) => {
      const [, email = '', password = ''] =
        new RegExp(`${role}:\\s+(\\S+)\\s+(\\S+)`).exec(printed) ?? [];
      return { email, password };
    };
    const listed = await demo('list');
    expect(listed).toContain(name);
    expect(listed).not.toContain(login('Owner').password);

    await page.goto('/login?next=/app/staff');
    await signIn(page, login('Owner'));
    await expect(panel(page, 'All staff').getByRole('listitem')).toHaveCount(4);
    await expect(panel(page, 'Time off requests')).toContainText('Maren Lindholm');
    await expect(panel(page, 'Business holidays')).toContainText('Team day');

    const context = await browser.newContext({ baseURL: 'http://localhost:3100' });
    const hers = await context.newPage();
    await hers.goto('/login?next=/app/staff');
    await signIn(hers, login('Staff'));
    await expect(hers.getByRole('heading', { name: 'Schedule of Maren Lindholm' })).toBeVisible();
    await context.close();

    await demo('revoke', name);
    // The page is still open, but there is nothing left behind it.
    await page.reload();
    await expect(page.getByText('Maren Lindholm')).toHaveCount(0);
    await expect(page).toHaveURL(/\/login$/);
    // The cookies are gone too, so the browser is not stuck with the old account.
    await page.goto('/app/calendar');
    await expect(page).toHaveURL(/\/login$/);
  } finally {
    await demo('revoke', name).catch(() => undefined);
  }
});

test('a demo account gets no email about its password', async ({ page, accounts }) => {
  const name = `Test ${randomUUID()}`;
  try {
    const demoEmail = /Owner:\s+(\S+)/.exec(await demo('issue', name))?.[1] ?? '';
    const user = await accounts.createUser();
    // The answer is the same, but only the second one gets an email.
    for (const email of [demoEmail, user.email]) {
      await page.goto('/forgot-password');
      await field(page, 'Email').fill(email);
      await page.getByRole('main').getByRole('button').first().click();
      await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    }
    await accounts.linkFrom(user.email, 'Choose a new password');
    const query = encodeURIComponent(`to:${demoEmail}`);
    const found = await fetch(`http://localhost:8025/api/v1/search?query=${query}`);
    expect(await found.json()).toMatchObject({ messages: [] });
  } finally {
    await demo('revoke', name).catch(() => undefined);
  }
});
