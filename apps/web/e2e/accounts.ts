import { randomUUID } from 'node:crypto';
import { loadTestEnv, openTestDatabase, testEnv } from '@bookly/db/testing';
import { expect, test as base, type Page } from '@playwright/test';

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

    /** Like someone who signed up with Google: confirmed, but without a password. */
    async createUserWithoutPassword(): Promise<string> {
      const email = this.newEmail();
      await send(`${auth}/admin/users`, secret, { email, email_confirm: true });
      return email;
    },

    createBusiness: (owner: User, name: string) =>
      send<{ id: string }>(`${API}/businesses`, asUser(owner), {
        name,
        timezone: 'Europe/Copenhagen',
        currency: 'EUR',
      }),

    /** Returns the path of the invitation link. */
    async invite(owner: User, businessId: string, email: string, role: 'admin' | 'staff') {
      const path = `${API}/businesses/${businessId}/invitations`;
      const { url } = await send<{ url: string }>(path, asUser(owner), { email, role });
      return new URL(url).pathname;
    },

    acceptInvitation: (user: User, path: string) =>
      send(`${API}/invitations/accept`, asUser(user), { token: path.split('/').at(-1) }),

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

export const test = base.extend<{ accounts: ReturnType<typeof openAccounts> }>({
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

export async function signIn(page: Page, { email, password }: Pick<User, 'email' | 'password'>) {
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export { expect };
