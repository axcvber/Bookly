import { randomUUID } from 'node:crypto';
import { openTestDatabase } from '@bookly/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import {
  connectPaymentAccount,
  disconnectPaymentAccount,
  createBusiness,
  getPaymentAccount,
  getProfile,
  isReadyForPayments,
  savePaymentAccountState,
  updateProfile,
  type StripeAccountState,
} from '../src/index.js';

const { db, createUser, cleanUp } = openTestDatabase();
const users: string[] = [];
afterAll(() => cleanUp(users));

const start = new Date('2026-12-30T10:00:00Z');
const after = (seconds: number) => new Date(start.getTime() + seconds * 1000);
const newId = () => `acct_${randomUUID().replaceAll('-', '')}`;
const state = (change: Partial<StripeAccountState> = {}): StripeAccountState => ({
  ...{ id: newId(), isClosed: false, cardPayments: 'restricted', payouts: 'restricted' },
  ...{ waitsForOwner: true, ...change },
});

async function newBusiness() {
  const userId = await createUser();
  users.push(userId);
  const input = { name: 'Atelier Nord', timezone: 'Europe/Copenhagen', currency: 'DKK' };
  const user = { id: userId, email: 'owner@bookly.test' };
  const { id: tenantId } = await createBusiness(db, user, input);
  const actor = { tenantId, userId };
  const setCountry = async (country: string | null) => {
    const { name, slug, timezone, currency } = await getProfile(db, tenantId);
    const others = { accentColor: null, address: null, phone: null, contactEmail: null };
    const profile = { ...others, name, slug, timezone, currency, country };
    return updateProfile(db, { ...actor, now: start }, profile);
  };
  await setCountry('DK');
  const get = () => getPaymentAccount(db, tenantId);
  const connect = async (account: StripeAccountState, askedAt = start) =>
    connectPaymentAccount(db, actor, await get(), account, askedAt);
  const save = async (change: Partial<StripeAccountState>, askedAt: Date) => {
    const id = (await get()).accountId ?? '';
    await savePaymentAccountState(db, tenantId, state({ id, ...change }), askedAt);
    return get();
  };
  return { tenantId, actor, get, connect, save, setCountry };
}

it('starts without an account', async () => {
  const { get } = await newBusiness();
  expect(await get()).toEqual({
    ...{ status: 'none', needsAction: false, accountId: null },
    ...{ businessName: 'Atelier Nord', country: 'DK', connections: 0 },
  });
});

const active = { cardPayments: 'active', payouts: 'active', waitsForOwner: false } as const;
describe('the status', () => {
  it.each<[string, Partial<StripeAccountState>, string, boolean]>([
    ['waits for the owner', {}, 'incomplete', true],
    ['nothing decided', { cardPayments: null, waitsForOwner: false }, 'incomplete', true],
    ['pending', { cardPayments: 'pending', waitsForOwner: false }, 'in_review', false],
    ['stopped, but not by the owner', { waitsForOwner: false }, 'in_review', false],
    ['ready', active, 'ready', false],
    ['ready, Stripe has a question', { ...active, waitsForOwner: true }, 'ready', true],
    ['ready, no payouts', { ...active, payouts: 'restricted' }, 'ready', true],
    ['ready, payouts are checked', { ...active, payouts: 'pending' }, 'ready', false],
    ['rejected', { cardPayments: 'rejected' }, 'refused', false],
    ['unsupported', { cardPayments: 'unsupported' }, 'refused', false],
    ['closed', { ...active, isClosed: true }, 'closed', false],
  ])('%s', async (_, change, status, needsAction) => {
    const { connect } = await newBusiness();
    const account = await connect(state(change));
    expect(account).toMatchObject({ status, needsAction });
    expect(isReadyForPayments(account)).toBe(status === 'ready');
  });
});

it('keeps the first of two accounts that were made at the same moment', async () => {
  const { actor, get, tenantId } = await newBusiness();
  const before = await get();
  const accounts = [state(), state()];
  const results = await Promise.all(
    accounts.map((account) => connectPaymentAccount(db, actor, before, account, start)),
  );
  expect(results[0]).toEqual(results[1]);
  expect(accounts.map(({ id }) => id)).toContain(results[0]?.accountId);
  const log = await db.withTenant(tenantId, (tx) =>
    tx.auditLogEntry.findMany({ where: { action: 'payments.connected' } }),
  );
  expect(log.map(({ data }) => data)).toEqual([{ accountId: results[0]?.accountId }]);
});

it('never replaces a newer answer with an older one', async () => {
  const { connect, save } = await newBusiness();
  await connect(state());
  expect(await save(active, after(20))).toMatchObject({ status: 'ready' });
  expect(await save({}, after(10))).toMatchObject({ status: 'ready' });
  expect(await save({}, after(30))).toMatchObject({ status: 'incomplete' });
});

it('replaces only an account that is closed, and then ignores the old one', async () => {
  const { connect, get, save, tenantId } = await newBusiness();
  const old = await connect(state(active));
  await save({ isClosed: true }, after(10));
  const account = state();
  expect(await connect(account, after(20))).toMatchObject({
    ...{ status: 'incomplete', accountId: account.id },
  });
  const late = state({ id: old.accountId ?? '', ...active });
  await savePaymentAccountState(db, tenantId, late, after(30));
  expect(await get()).toMatchObject({ status: 'incomplete', accountId: account.id });
});

it('forgets an account that was disconnected, whatever Stripe still says about it', async () => {
  const { actor, connect, get, tenantId } = await newBusiness();
  const account = state(active);
  await connect(account);
  await Promise.all([disconnectPaymentAccount(db, actor), disconnectPaymentAccount(db, actor)]);
  await savePaymentAccountState(db, tenantId, account, after(60));
  expect(await get()).toMatchObject({ status: 'none', accountId: null, connections: 1 });
  expect(await db.findTenantIdByStripeAccount(account.id)).toBeNull();
  const log = await db.withTenant(tenantId, (tx) =>
    tx.auditLogEntry.findMany({ where: { action: 'payments.disconnected' } }),
  );
  expect(log.map(({ data }) => data)).toEqual([{ accountId: account.id }]);
});

it('cannot belong to two businesses, and is found without knowing the business', async () => {
  const [one, two] = [await newBusiness(), await newBusiness()];
  const account = state();
  await one.connect(account);
  await expect(two.connect(account)).rejects.toThrow();
  expect(await db.findTenantIdByStripeAccount(account.id)).toBe(one.tenantId);
  expect(await db.findTenantIdByStripeAccount(newId())).toBeNull();
});

it('fixes the country while an account is connected', async () => {
  const { connect, save, setCountry } = await newBusiness();
  await connect(state());
  await expect(setCountry('NO')).rejects.toMatchObject({ code: 'COUNTRY_FIXED' });
  await save({ isClosed: true }, after(10));
  expect(await setCountry('NO')).toMatchObject({ country: 'NO' });
});

it('does not connect an account that was made for another country', async () => {
  const { actor, get, setCountry } = await newBusiness();
  const before = await get();
  await setCountry('NO');
  expect(await connectPaymentAccount(db, actor, before, state(), start)).toMatchObject({
    ...{ status: 'none', accountId: null, country: 'NO' },
  });
});
