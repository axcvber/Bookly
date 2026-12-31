import { expect, it, vi } from 'vitest';
import { createPayments, PaymentsError } from './index.js';

const secretKey = 'sk_test_not_a_real_key';
const SECRET = 'freja@example.com';

/** Stripe, answering with this. */
function stripe(status: number, body: object) {
  const request = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json', 'stripe-should-retry': 'false' },
      }),
    ),
  );
  const sent = () => {
    const [url, init] = request.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    const text = typeof init?.body === 'string' ? init.body : '{}';
    return {
      url: typeof url === 'string' ? url : '',
      headers,
      body: JSON.parse(text || '{}') as unknown,
    };
  };
  return { payments: createPayments({ secretKey, request }), sent, request };
}

/** As the sandbox answered on 30 December 2026, shortened. */
const entry = (from: string, status: string) => ({
  ...{ awaiting_action_from: from, description: 'configuration.merchant.mcc' },
  minimum_deadline: { status },
});
const account = (card?: string, payouts?: string, entries: object[] = []) => ({
  ...{ id: 'acct_1', object: 'v2.core.account', closed: false, contact_email: SECRET },
  configuration: {
    merchant: {
      capabilities: {
        ...(card && { card_payments: { status: card, status_details: [] } }),
        ...(payouts && { stripe_balance: { payouts: { status: payouts, status_details: [] } } }),
      },
    },
  },
  requirements: { entries, summary: {} },
});
const state = { id: 'acct_1', isClosed: false, cardPayments: null, payouts: null };

it('makes an account with fixed rules and an idempotency key', async () => {
  const past = [entry('user', 'past_due')];
  const { payments, sent } = stripe(200, account('restricted', 'restricted', past));
  const input = { businessName: 'Atelier Nord', email: 'owner@bookly.test', country: 'DK' };
  expect(await payments.createAccount(input, 'the-key')).toEqual({
    ...{ ...state, cardPayments: 'restricted', payouts: 'restricted', waitsForOwner: true },
  });
  expect(sent().url).toBe('https://api.stripe.com/v2/core/accounts');
  expect(sent().headers.get('idempotency-key')).toBe('the-key');
  expect(sent().body).toEqual({
    ...{ display_name: 'Atelier Nord', contact_email: 'owner@bookly.test' },
    ...{ identity: { country: 'DK' }, dashboard: 'full' },
    defaults: { responsibilities: { fees_collector: 'stripe', losses_collector: 'stripe' } },
    configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
    include: ['configuration.merchant', 'requirements'],
  });
});

it.each<[string, object, object]>([
  ['nothing decided yet', { id: 'acct_1' }, { waitsForOwner: false }],
  [
    'ready, and more is needed one day',
    account('active', 'active', [entry('user', 'eventually_due')]),
    { cardPayments: 'active', payouts: 'active', waitsForOwner: false },
  ],
  [
    'ready, but soon not any more',
    account('active', 'active', [entry('user', 'currently_due')]),
    { cardPayments: 'active', payouts: 'active', waitsForOwner: true },
  ],
  [
    'Stripe itself has to act',
    account('pending', 'pending', [entry('stripe', 'past_due')]),
    { cardPayments: 'pending', payouts: 'pending', waitsForOwner: false },
  ],
  ['closed', { id: 'acct_1', closed: true }, { isClosed: true, waitsForOwner: false }],
])('reads an account: %s', async (_, answer, expected) => {
  const { payments, sent } = stripe(200, answer);
  // The whole answer, so that no name or address can slip through.
  expect(await payments.fetchAccount('acct_1')).toEqual({ ...state, ...expected });
  expect(sent().url).toContain('/v2/core/accounts/acct_1?include');
});

it('makes a link that asks for everything at once', async () => {
  const url = 'https://connect.stripe.com/setup/x';
  const { payments, sent } = stripe(200, { object: 'v2.core.account_link', url });
  const link = {
    accountId: 'acct_1',
    returnUrl: 'https://a.test/r',
    expiredUrl: 'https://a.test/e',
  };
  expect(await payments.createOnboardingLink(link)).toBe(url);
  expect(sent().body).toEqual({
    account: 'acct_1',
    use_case: {
      type: 'account_onboarding',
      account_onboarding: {
        collection_options: { fields: 'eventually_due' },
        ...{ return_url: 'https://a.test/r', refresh_url: 'https://a.test/e' },
      },
    },
  });
});

it.each([
  [400, 'identity_country_required', 'refused'],
  [403, 'forbidden', 'no_access'],
  [401, 'invalid_v2_key', 'unavailable'],
  [429, 'rate_limit', 'unavailable'],
  [500, 'api_error', 'unavailable'],
])('turns the answer %i %s into "%s", without its text', async (status, code, kind) => {
  const { payments } = stripe(status, { error: { code, message: `About ${SECRET}` } });
  const error: unknown = await payments.fetchAccount('acct_1').catch((problem: unknown) => problem);
  expect(error).toBeInstanceOf(PaymentsError);
  expect(error).toMatchObject({ kind });
  expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/freja|sk_test/);
});

it('is unavailable when Stripe cannot be reached or answers something else', async () => {
  const request = () => Promise.reject(new Error(SECRET));
  const offline = createPayments({ secretKey, request }).fetchAccount('acct_1');
  await expect(offline).rejects.toMatchObject({ kind: 'unavailable' });
  const odd = stripe(200, { id: 'acct_1', configuration: { merchant: 'odd' } }).payments;
  await expect(odd.fetchAccount('acct_1')).rejects.toMatchObject({ kind: 'unavailable' });
});

it('waits long enough for a new account, which takes Stripe about five seconds', async () => {
  vi.useFakeTimers();
  try {
    const request = vi.fn<typeof fetch>(
      (_, init) =>
        new Promise((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          setTimeout(() => resolve(new Response(JSON.stringify(account()))), 6000);
        }),
    );
    const input = { businessName: 'Atelier Nord', email: 'owner@bookly.test', country: 'DK' };
    const created = createPayments({ secretKey, request }).createAccount(input, 'the-key');
    await vi.advanceTimersByTimeAsync(6000);
    expect(await created).toMatchObject({ id: 'acct_1' });
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

const intent = (change: object = {}) => ({
  ...{ id: 'pi_1', object: 'payment_intent', amount: 2000, amount_received: 0, currency: 'eur' },
  ...{ status: 'requires_payment_method', client_secret: 'pi_1_secret_x', receipt_email: SECRET },
  metadata: { bookly_business_id: 'the-business', bookly_payment_id: 'the-payment' },
  ...change,
});

it('asks for a payment on the account of the business, only with a card', async () => {
  const { payments, request } = stripe(200, intent());
  const input = {
    ...{ accountId: 'acct_1', amountMinor: 2000, currency: 'EUR' },
    ...{ tenantId: 'the-business', paymentId: 'the-payment' },
  };
  // The whole answer, so that nothing about the customer can slip through.
  expect(await payments.createPayment(input)).toEqual({
    ...{ id: 'pi_1', status: 'waiting', amountMinor: 2000, receivedMinor: 0, currency: 'EUR' },
    ...{ clientSecret: 'pi_1_secret_x', tenantId: 'the-business', paymentId: 'the-payment' },
  });
  const [url, init] = request.mock.calls[0] ?? [];
  expect(url).toBe('https://api.stripe.com/v1/payment_intents');
  const headers = new Headers(init?.headers);
  expect(headers.get('stripe-account')).toBe('acct_1');
  expect(headers.get('idempotency-key')).toBe('payment-the-payment');
  expect(Object.fromEntries(new URLSearchParams(init?.body as string))).toEqual({
    ...{ amount: '2000', currency: 'eur', 'allowed_payment_method_types[0]': 'card' },
    'metadata[bookly_business_id]': 'the-business',
    'metadata[bookly_payment_id]': 'the-payment',
  });
});

it.each([
  ['succeeded', 'succeeded'],
  ['processing', 'processing'],
  ['canceled', 'canceled'],
  ['requires_action', 'waiting'],
  ['something_new', 'waiting'],
])('reads a payment that is %s as %s', async (status, expected) => {
  const { payments, request } = stripe(200, intent({ status, metadata: {} }));
  const payment = await payments.fetchPayment('pi_1', 'acct_1');
  expect(payment).toMatchObject({ status: expected, tenantId: null, paymentId: null });
  expect(new Headers(request.mock.calls[0]?.[1]?.headers).get('stripe-account')).toBe('acct_1');
});
