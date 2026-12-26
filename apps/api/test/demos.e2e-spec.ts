import { randomUUID } from 'node:crypto';
import { openAdminDatabase, type AdminDatabase } from '@bookly/db/admin';
import { testEnv } from '@bookly/db/testing';
import type { MeResponse, ProfileResponse, StaffListResponse } from '@bookly/shared';
import { Accounts, type NewAccount } from '../src/demos/accounts.js';
import {
  deleteExpiredDemos,
  issueDemo,
  MAX_DAYS,
  revokeDemo,
  type DemoServices,
} from '../src/demos/demos.js';
import { FilesService } from '../src/files/files.service.js';
import { startApi, type TestApi } from './api.js';

const DAY = 86_400_000;

let api: TestApi;
let admin: AdminDatabase;
let services: DemoServices;
const names: string[] = [];

beforeAll(async () => {
  api = await startApi();
  admin = openAdminDatabase(testEnv('MIGRATION_DATABASE_URL'));
  services = {
    ...{ db: api.db, admin, files: api.app.get(FilesService) },
    linkSecret: 'only-for-tests'.repeat(3),
    accounts: new Accounts({
      SUPABASE_URL: testEnv('SUPABASE_URL'),
      SUPABASE_PUBLISHABLE_KEY: testEnv('SUPABASE_PUBLISHABLE_KEY'),
      JWT_SECRET: testEnv('JWT_SECRET'),
    }),
  };
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  // Only our own: the local database can hold real demos.
  for (const name of names) await revokeDemo(services, name).catch(() => undefined);
  await admin.disconnect();
  await api.stop();
});

const newName = () => {
  const name = `Test ${randomUUID()}`;
  names.push(name);
  return name;
};
const issue = (options: { name?: string; days?: number; now?: Date } = {}) =>
  issueDemo(services, { name: newName(), now: new Date(), ...options });

async function signIn({ email, password }: NewAccount): Promise<string | null> {
  const response = await fetch(`${testEnv('SUPABASE_URL')}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: testEnv('SUPABASE_PUBLISHABLE_KEY'),
      'content-type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) return null;
  return ((await response.json()) as { access_token: string }).access_token;
}
const tokenOf = async (login: NewAccount) => (await signIn(login)) ?? '';
const find = async (name: string) => (await admin.listDemos()).find((demo) => demo.name === name);

it('gives each role an account that signs in the normal way', async () => {
  const now = new Date();
  const { demo, logins } = await issue({ now });
  expect(demo.expiresAt.getTime() - now.getTime()).toBe(7 * DAY);
  for (const role of ['owner', 'admin', 'staff'] as const) {
    expect(logins[role].email).toMatch(new RegExp(`^${role}\\.test-.+@demo\\.example$`));
    const me = await api.call('get', '/me', await tokenOf(logins[role]));
    expect((me.body as MeResponse).businesses).toMatchObject([
      { id: demo.tenantId, name: 'Atelier Nord', role },
    ]);
  }
  expect(await signIn({ ...logins.owner, password: 'wrong-password' })).toBeNull();
});

it('keeps two demos apart', async () => {
  const [one, two] = [await issue(), await issue()];
  const path = `/businesses/${two.demo.tenantId}/staff`;
  const response = await api.call('get', path, await tokenOf(one.logins.owner));
  expect(response.status).toBe(404);
});

it('is deleted completely, and nothing else is', async () => {
  const [gone, kept] = [await issue(), await issue()];
  const token = await tokenOf(gone.logins.owner);
  const path = `/businesses/${gone.demo.tenantId}`;
  const profile = (await api.call('get', `${path}/profile`, token)).body as ProfileResponse;
  const { staff } = (await api.call('get', `${path}/staff`, token)).body as StaffListResponse;
  const images = [profile.coverUrl, ...staff.map(({ photoUrl }) => photoUrl)];
  // A second business of the demo, and one that also has an owner from outside.
  const create = (name: string) =>
    api.call('post', '/businesses', token).send({ name, timezone: 'UTC', currency: 'EUR' });
  const second = (await create('Second')).body as { id: string };
  const shared = (await create('Shared')).body as { id: string };
  const outsider = await api.signUp();
  await api.db.withTenant(shared.id, (tx) =>
    tx.membership.create({
      data: { tenantId: shared.id, userId: outsider.id, email: outsider.email, role: 'owner' },
    }),
  );

  await revokeDemo(services, ` ${gone.demo.name} `);

  expect(await find(gone.demo.name)).toBeUndefined();
  for (const login of Object.values(gone.logins)) expect(await signIn(login)).toBeNull();
  // The login token itself is still valid for a while, but opens nothing.
  expect((await api.call('get', `${path}/staff`, token)).status).toBe(404);
  const left = async (id: string) =>
    (await api.db.withTenant(id, (tx) => tx.tenant.findMany())).length;
  expect(await left(gone.demo.tenantId)).toBe(0);
  expect(await left(second.id)).toBe(0);
  expect(await left(shared.id)).toBe(1);
  for (const url of images) {
    expect((await fetch(`${url}?${randomUUID()}`)).ok).toBe(false);
  }

  expect(await signIn(kept.logins.owner)).not.toBeNull();
  expect(await left(kept.demo.tenantId)).toBe(1);
});

it('is deleted once it has expired, and not before', async () => {
  // In the past, so that no real demo in this database is old enough.
  const now = new Date('2020-01-01T12:00:00Z');
  const [short, long] = [await issue({ now, days: 1 }), await issue({ now, days: 2 })];
  expect(await deleteExpiredDemos(services, new Date(now.getTime() + DAY - 1))).toEqual({
    ...{ deleted: 0, failed: 0 },
  });
  expect(await deleteExpiredDemos(services, new Date(now.getTime() + DAY))).toEqual({
    ...{ deleted: 1, failed: 0 },
  });
  expect(await find(short.demo.name)).toBeUndefined();
  expect(await find(long.demo.name)).toBeDefined();
});

it('is tried again when it could not be deleted', async () => {
  const now = new Date('2020-01-01T12:00:00Z');
  const { demo } = await issue({ now, days: 1 });
  const later = new Date(now.getTime() + DAY);
  vi.spyOn(Accounts.prototype, 'remove').mockRejectedValueOnce(new Error('Auth is down'));
  expect(await deleteExpiredDemos(services, later)).toEqual({ deleted: 0, failed: 1 });
  expect(await find(demo.name)).toBeDefined();
  expect(await deleteExpiredDemos(services, later)).toEqual({ deleted: 1, failed: 0 });
});

it('leaves nothing behind when it stops halfway', async () => {
  const name = newName();
  const accounts = vi.spyOn(Accounts.prototype, 'create');
  const files = vi.spyOn(FilesService.prototype, 'save');
  files.mockImplementationOnce(() => Promise.reject(new Error('The storage is down')));
  await expect(issue({ name })).rejects.toThrow('The storage is down');
  expect(await find(name)).toBeUndefined();
  expect(accounts).toHaveBeenCalledTimes(3);
  for (const [login] of accounts.mock.calls) expect(await signIn(login)).toBeNull();
});

it('has one demo for each name', async () => {
  const { demo, logins } = await issue();
  await expect(issue({ name: demo.name })).rejects.toThrow('Revoke it first');
  expect(await signIn(logins.owner)).not.toBeNull();
});

it.each([
  [{ name: ' ' }, 'name'],
  [{ name: 'x'.repeat(81) }, 'name'],
  [{ days: 0 }, '--days'],
  [{ days: MAX_DAYS + 1 }, '--days'],
  [{ days: 1.5 }, '--days'],
  [{ days: Number('soon') }, '--days'],
])('refuses %j', async (options, message) => {
  const before = (await admin.listDemos()).length;
  await expect(issue(options)).rejects.toThrow(message);
  expect(await admin.listDemos()).toHaveLength(before);
});

it('does not know a demo that does not exist', async () => {
  await expect(revokeDemo(services, 'Nobody')).rejects.toThrow('There is no demo for "Nobody".');
});

it('stores no password', async () => {
  const { demo, logins } = await issue();
  const entries = await api.db.withTenant(demo.tenantId, (tx) => tx.auditLogEntry.findMany());
  const stored = JSON.stringify([await admin.listDemos(), entries]);
  for (const { password } of Object.values(logins)) expect(stored).not.toContain(password);
});
