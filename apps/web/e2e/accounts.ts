import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import {
  addFailedNotification,
  addTestAppointment,
  connectTestStripe,
  loadTestEnv,
  openTestDatabase,
  testEnv,
  type TestAppointment,
} from '@bookly/db/testing';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Locator, type Page } from '@playwright/test';

const API = 'http://localhost:3101';
const MAILPIT = 'http://localhost:8025/api/v1';

interface User {
  email: string;
  password: string;
  token: string;
}

async function send<T>(url: string, headers: Record<string, string>, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${response.status} from ${new URL(url).pathname}`);
  return (await response.json()) as T;
}

function openAccounts() {
  loadTestEnv();
  const auth = `${testEnv('SUPABASE_URL')}/auth/v1`;
  const secret = { apikey: testEnv('SUPABASE_SECRET_KEY') };
  const emails: string[] = [];
  const asUser = (user: User) => ({ authorization: `Bearer ${user.token}` });

  return {
    /** An address that is deleted after the test, with its account and emails. */
    newEmail(): string {
      const email = `${randomUUID()}@bookly.test`;
      emails.push(email);
      return email;
    },

    async createUser(): Promise<User> {
      const email = this.newEmail();
      const password = randomUUID();
      await send(`${auth}/admin/users`, secret, { email, password, email_confirm: true });
      const { access_token: token } = await send<{ access_token: string }>(
        `${auth}/token?grant_type=password`,
        { apikey: testEnv('SUPABASE_PUBLISHABLE_KEY') },
        { email, password },
      );
      return { email, password, token };
    },

    createBusiness: (owner: User, name: string) =>
      send<{ id: string; slug: string }>(`${API}/businesses`, asUser(owner), {
        name,
        timezone: 'Europe/Copenhagen',
        currency: 'EUR',
      }),

    createService: (owner: User, businessId: string, name: string) =>
      send<{ id: string }>(`${API}/businesses/${businessId}/services`, asUser(owner), {
        ...{ name, categoryId: null, description: null, durationMin: 45 },
        ...{ bufferBeforeMin: 0, bufferAfterMin: 0, priceMinor: 8500, currency: 'EUR' },
      }),

    /** Someone who can be booked, with the login of a member if there is an email. */
    async createStaff(
      owner: User,
      businessId: string,
      name: string,
      { email, serviceIds = [] }: { email?: string; serviceIds?: string[] } = {},
    ) {
      const path = `${API}/businesses/${businessId}`;
      const { members } = (await (
        await fetch(`${path}/members`, { headers: asUser(owner) })
      ).json()) as { members: { id: string; email: string }[] };
      return send<{ id: string }>(`${path}/staff`, asUser(owner), {
        ...{ name, title: null, serviceIds },
        membershipId: members.find((member) => member.email === email)?.id ?? null,
      });
    },

    /** Changes something of a business through the API. */
    async change(owner: User, businessId: string, method: string, path: string, body?: object) {
      const response = await fetch(`${API}/businesses/${businessId}${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...asUser(owner) },
        ...(body && { body: JSON.stringify(body) }),
      });
      if (!response.ok) throw new Error(`${response.status} from ${method} ${path}`);
    },

    /** Lets customers book online. Needs someone who offers a service. */
    publish(owner: User, businessId: string) {
      return this.change(owner, businessId, 'PUT', '/published', { isPublished: true });
    },

    async createAppointment(appointment: TestAppointment) {
      const database = openTestDatabase();
      try {
        return await addTestAppointment(database.db, appointment);
      } finally {
        await database.cleanUp([]);
      }
    },

    /** Lets services ask for a payment. Stripe itself does not know the account. */
    async connectStripe(tenantId: string) {
      const database = openTestDatabase();
      try {
        await connectTestStripe(database.db, tenantId);
      } finally {
        await database.cleanUp([]);
      }
    },

    /** Ends the only payment of a business, and returns its ID. */
    async releasePayment(tenantId: string, slug: string): Promise<string> {
      const database = openTestDatabase();
      try {
        const { id } = await database.db.withTenant(tenantId, (tx) =>
          tx.payment.findFirstOrThrow(),
        );
        const path = `${API}/public/businesses/${slug}/payments/${id}/release`;
        const { status } = await fetch(path, { method: 'POST' });
        if (status !== 204) throw new Error(`${status} from releasing a payment`);
        return id;
      } finally {
        await database.cleanUp([]);
      }
    },

    async createFailedEmail(tenantId: string, appointmentId: string) {
      const database = openTestDatabase();
      try {
        return await addFailedNotification(database.db, { tenantId, appointmentId });
      } finally {
        await database.cleanUp([]);
      }
    },

    /** Returns the path of the invitation link. */
    async invite(owner: User, businessId: string, email: string, role: 'admin' | 'staff') {
      const path = `${API}/businesses/${businessId}/invitations`;
      const { url } = await send<{ url: string }>(path, asUser(owner), { email, role });
      return new URL(url).pathname;
    },

    async openInvitations(user: User, businessId: string): Promise<string[]> {
      const path = `${API}/businesses/${businessId}/invitations`;
      const { invitations } = (await (await fetch(path, { headers: asUser(user) })).json()) as {
        invitations: { email: string }[];
      };
      return invitations.map(({ email }) => email);
    },

    acceptInvitation: (user: User, path: string) =>
      send(`${API}/invitations/accept`, asUser(user), { token: path.split('/').at(-1) }),

    /** Sends the emails that wait, like the worker. The links go to WEB_URL. */
    async sendEmails() {
      const script = `${import.meta.dirname}/../../worker/scripts/send-due.mjs`;
      const env = { ...process.env, WEB_URL: 'http://localhost:3100' };
      await promisify(execFile)(process.execPath, [script], { env });
    },

    /** The path of the link in the newest email with this subject. */
    async linkFrom(email: string, subject: string): Promise<string> {
      const query = encodeURIComponent(`to:${email} subject:"${subject}"`);
      let id: string | undefined;
      await expect
        .poll(async () => {
          const found = (await (await fetch(`${MAILPIT}/search?query=${query}`)).json()) as {
            messages: { ID: string }[];
          };
          return (id = found.messages[0]?.ID);
        })
        .toBeTruthy();
      const message = (await (await fetch(`${MAILPIT}/message/${id}`)).json()) as { HTML: string };
      const href = /href="([^"]+)"/.exec(message.HTML)?.[1]?.replaceAll('&amp;', '&');
      if (!href) throw new Error('The email has no link');
      const { pathname, search } = new URL(href);
      return pathname + search;
    },

    async cleanUp() {
      const database = openTestDatabase();
      const ids: string[] = [];
      for (const email of emails) {
        const url = `${auth}/admin/users?filter=${encodeURIComponent(email)}`;
        const { users } = (await (await fetch(url, { headers: secret })).json()) as {
          users: { id: string; email: string }[];
        };
        // Compared again, so that nothing but our own accounts can be deleted.
        ids.push(...users.filter((user) => user.email === email).map(({ id }) => id));
        const query = encodeURIComponent(`to:${email}`);
        await fetch(`${MAILPIT}/search?query=${query}`, { method: 'DELETE' });
      }
      await database.cleanUp(ids);
    },
  };
}

interface Fixtures {
  accounts: ReturnType<typeof openAccounts>;
  securityPolicy: void;
}

export const test = base.extend<Fixtures>({
  // Runs for every test: nothing we build may break our own security policy.
  securityPolicy: [
    async ({ page }, provide) => {
      const blocked: string[] = [];
      page.on('console', (message) => {
        const text = message.text();
        // Playwright's recorder reads images that the page opens. Our code does not.
        if (text.startsWith("Connecting to 'blob:")) return;
        if (text.includes('Content Security Policy')) blocked.push(text);
      });
      await provide();
      expect(blocked).toEqual([]);
    },
    { auto: true },
  ],
  accounts: async ({}, provide) => {
    const accounts = openAccounts();
    try {
      await provide(accounts);
    } finally {
      await accounts.cleanUp();
    }
  },
});

/** Next.js keeps earlier pages in the document, but hidden. */
export const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).filter({ visible: true });

/** Opens a list and takes the option with exactly this text. */
export async function chooseOption(page: Page, label: string, option: string) {
  const list = page.getByRole('listbox');
  await clickUntil(field(page, label), list);
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(list).toHaveCount(0);
}

export async function signIn(page: Page, { email, password }: Pick<User, 'email' | 'password'>) {
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/**
 * Opens a menu or dialog. A page that was just loaded shows its buttons slightly
 * before they work.
 */
export async function clickUntil(button: Locator, popup: Locator) {
  // A menu that is still fading out does not count.
  const result = popup.and(button.page().locator('[data-open], [data-open] *'));
  await expect(async () => {
    // Short, because before the styles load it can find the button of the other
    // screen size, which then stays hidden.
    if (!(await result.isVisible())) await button.click({ timeout: 1000 });
    await expect(result).toBeVisible({ timeout: 1000 });
  }).toPass();
}

export async function expectAccessible(page: Page, { ignore = [] as string[] } = {}) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Next.js sets it slightly after the page.
  await expect(page).toHaveTitle(/Bookly/);
  // Otherwise it can measure a colour while a dialog is still fading in.
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().map((animation) => animation.finished)),
  );
  const { violations } = await new AxeBuilder({ page })
    .exclude('nextjs-portal')
    .disableRules(ignore)
    .analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target)}`)).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

export { expect };
