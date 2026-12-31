import { randomUUID } from 'node:crypto';
import { PaymentsError, type PaymentAccountState, type Payments } from '@bookly/payments';
import type { BusinessResponse, ErrorResponse, OnboardingLinkResponse } from '@bookly/shared';
import { Logger } from '@nestjs/common';
import { onboardingLimit } from '../src/limits/limits.js';
import { startApi, type TestApi } from './api.js';

/** Stands in for Stripe: remembers its accounts, and gives the same one for the same key. */
const stripe = {
  accounts: new Map<string, PaymentAccountState>(),
  byKey: new Map<string, string>(),
  problem: undefined as PaymentsError | undefined,
};
const answer = <T>(value: () => T): Promise<T> =>
  stripe.problem ? Promise.reject(stripe.problem) : Promise.resolve(value());
const payments = {
  createAccount: vi.fn<Payments['createAccount']>((_, key) =>
    answer(() => {
      const id = stripe.byKey.get(key) ?? `acct_${randomUUID().replaceAll('-', '')}`;
      stripe.byKey.set(key, id);
      const state = {
        ...{ id, isClosed: false, waitsForOwner: true },
        ...{ cardPayments: 'restricted' as const, payouts: 'restricted' as const },
      };
      stripe.accounts.set(id, state);
      return state;
    }),
  ),
  createOnboardingLink: vi.fn<Payments['createOnboardingLink']>(({ accountId }) =>
    answer(() => `https://connect.stripe.com/setup/${accountId}`),
  ),
  fetchAccount: vi.fn<Payments['fetchAccount']>((id) => answer(() => stripe.accounts.get(id)!)),
  createPayment: () => Promise.reject(new Error('not expected')),
  fetchPayment: () => Promise.reject(new Error('not expected')),
};

let api: TestApi;
beforeAll(async () => {
  api = await startApi({ payments });
});
afterAll(() => api.stop());
beforeEach(() => {
  stripe.problem = undefined;
  vi.clearAllMocks();
});
afterEach(() => vi.restoreAllMocks());

async function newBusiness(country: string | null = 'DK') {
  const owner = await api.signUp();
  const region = { timezone: 'Europe/Copenhagen', currency: 'DKK' };
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Atelier Nord', ...region });
  const { id, slug } = created.body as BusinessResponse;
  const path = `/businesses/${id}`;
  const setCountry = (value: string | null) =>
    api.call('patch', `${path}/profile`, owner.token).send({
      ...{ name: 'Atelier Nord', slug, ...region, accentColor: null, address: null },
      ...{ phone: null, contactEmail: null, country: value },
    });
  if (country) expect((await setCountry(country)).status).toBe(200);
  const get = async () => (await api.call('get', `${path}/payments`, owner.token)).body as unknown;
  const connect = () => api.call('post', `${path}/payments/onboarding`, owner.token);
  const check = () => api.call('post', `${path}/payments/check`, owner.token);
  /** What Stripe thinks of the account from now on. */
  const decide = (change: Partial<PaymentAccountState>) => {
    const id = payments.createOnboardingLink.mock.calls.at(-1)?.[0].accountId ?? '';
    stripe.accounts.set(id, { ...stripe.accounts.get(id)!, ...change });
  };
  return { id, owner, setCountry, get, connect, check, decide };
}
const active = { cardPayments: 'active', payouts: 'active', waitsForOwner: false } as const;
const codeOf = (response: { body: unknown }) => (response.body as ErrorResponse).code;

it('leads the owner to Stripe, and says what Stripe thinks afterwards', async () => {
  const business = await newBusiness();
  expect(await business.get()).toEqual({ status: 'none', needsAction: false, hasCountry: true });
  const response = await business.connect();
  expect(response.status).toBe(200);
  expect((response.body as OnboardingLinkResponse).url).toMatch(/^https:\/\/connect\.stripe\.com/);
  expect(payments.createAccount.mock.calls[0]?.[0]).toEqual({
    ...{ businessName: 'Atelier Nord', email: business.owner.email, country: 'DK' },
  });
  const link = payments.createOnboardingLink.mock.calls[0]?.[0];
  const back = `/app/settings/payments/return?business=${business.id}`;
  expect(link?.returnUrl).toMatch(new RegExp(`${back.replace('?', '\\?')}$`));
  expect(link?.expiredUrl).toBe(`${link?.returnUrl}&link=expired`);
  const incomplete = { status: 'incomplete', needsAction: true, hasCountry: true };
  expect(await business.get()).toEqual(incomplete);

  // Back without having finished, then continued.
  expect((await business.check()).body).toEqual(incomplete);
  expect((await business.connect()).status).toBe(200);
  expect(payments.createAccount).toHaveBeenCalledTimes(1);

  business.decide(active);
  const ready = { status: 'ready', needsAction: false, hasCountry: true };
  expect((await business.check()).body).toEqual(ready);
  expect(await business.get()).toEqual(ready);
  const again = await business.connect();
  expect([again.status, codeOf(again)]).toEqual([409, 'PAYMENTS_SET_UP']);
});

it('makes one account for two clicks at the same moment', async () => {
  const business = await newBusiness();
  const responses = await Promise.all([business.connect(), business.connect()]);
  const urls = responses.map(({ body }) => (body as OnboardingLinkResponse).url);
  expect(urls[0]).toBe(urls[1]);
});

it('needs a country, which then cannot change', async () => {
  const business = await newBusiness(null);
  const refused = await business.connect();
  expect([refused.status, codeOf(refused)]).toEqual([409, 'COUNTRY_MISSING']);
  expect(payments.createAccount).not.toHaveBeenCalled();
  await business.setCountry('NO');
  expect((await business.connect()).status).toBe(200);
  const fixed = await business.setCountry('DK');
  expect([fixed.status, codeOf(fixed)]).toEqual([409, 'COUNTRY_FIXED']);
});

it('makes a new account when the old one was closed', async () => {
  const business = await newBusiness();
  await business.connect();
  business.decide({ isClosed: true });
  expect((await business.check()).body).toMatchObject({ status: 'closed' });
  await business.connect();
  const [old, current] = payments.createAccount.mock.calls.map(([, key]) => key);
  expect(old).not.toBe(current);
  expect(await business.get()).toMatchObject({ status: 'incomplete' });
});

it('disconnects a wrong account, so that the country can change and a new one is made', async () => {
  const business = await newBusiness();
  const disconnect = () =>
    api.call('delete', `/businesses/${business.id}/payments`, business.owner.token);
  const accountIds = () =>
    payments.createOnboardingLink.mock.calls.map(([{ accountId }]) => accountId);
  await business.connect();
  const none = { status: 'none', needsAction: false, hasCountry: true };
  // Twice, as with an impatient click.
  for (let time = 0; time < 2; time++) {
    const response = await disconnect();
    expect([response.status, response.body]).toEqual([200, none]);
  }
  expect((await business.setCountry('NO')).status).toBe(200);
  await business.connect();
  // Also with exactly the same details: the last one was wrong for some reason.
  await disconnect();
  await business.connect();
  expect(new Set(accountIds()).size).toBe(3);
  expect(await business.get()).toMatchObject({ status: 'incomplete' });
});

it.each([
  ['unavailable', 503, 'STRIPE_NOT_AVAILABLE'],
  ['no_access', 503, 'STRIPE_NOT_AVAILABLE'],
  ['refused', 422, 'STRIPE_REFUSED'],
] as const)('saves nothing when Stripe is "%s"', async (kind, status, code) => {
  const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  const business = await newBusiness();
  stripe.problem = new PaymentsError('some_code', kind);
  const response = await business.connect();
  expect([response.status, codeOf(response)]).toEqual([status, code]);
  expect(warn).toHaveBeenCalledWith(`Stripe: some_code (${kind})`);
  expect(await business.get()).toMatchObject({ status: 'none' });
});

it('keeps what it knew when Stripe does not answer a check', async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  const business = await newBusiness();
  await business.connect();
  stripe.problem = new PaymentsError('api_error', 'unavailable');
  expect((await business.check()).status).toBe(503);
  expect(await business.get()).toMatchObject({ status: 'incomplete' });
});

it('does not ask Stripe about a business without an account', async () => {
  const business = await newBusiness();
  expect((await business.check()).body).toMatchObject({ status: 'none' });
  expect(payments.fetchAccount).not.toHaveBeenCalled();
});

it('limits how many links one person can get', async () => {
  const business = await newBusiness();
  for (let count = 0; count < onboardingLimit.max; count++) {
    expect((await business.connect()).status).toBe(200);
  }
  expect((await business.connect()).status).toBe(429);
});
