import { randomUUID } from 'node:crypto';
import { connectTestStripe } from '@bookly/db/testing';
import { PaymentsError, type Payments, type PaymentState } from '@bookly/payments';
import {
  addDays,
  dateIn,
  weekdays,
  type AvailabilityResponse,
  type BookedResponse,
  type BusinessResponse,
  type ErrorResponse,
  type PaymentResponse,
  type ServiceResponse,
  type StaffResponse,
} from '@bookly/shared';
import { AppLogger } from '../src/logging/app-logger.js';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';

/** Stands in for Stripe: the same payment always gives the same result. */
const stripe = {
  payments: new Map<string, PaymentState>(),
  problem: undefined as PaymentsError | undefined,
};
const notExpected = () => Promise.reject(new Error('not expected'));
const payments = {
  ...{ createAccount: notExpected, createOnboardingLink: notExpected, fetchAccount: notExpected },
  createPayment: vi.fn<Payments['createPayment']>((input) => {
    if (stripe.problem) return Promise.reject(stripe.problem);
    const { amountMinor, currency, tenantId, paymentId } = input;
    const id = `pi_${paymentId.replaceAll('-', '')}`;
    const state: PaymentState = {
      ...{ id, status: 'waiting', amountMinor, receivedMinor: 0, currency },
      ...{ clientSecret: `${id}_secret_x`, tenantId, paymentId },
    };
    if (!stripe.payments.has(id)) stripe.payments.set(id, state);
    return Promise.resolve(stripe.payments.get(id)!);
  }),
  fetchPayment: vi.fn<Payments['fetchPayment']>((id) =>
    stripe.problem ? Promise.reject(stripe.problem) : Promise.resolve(stripe.payments.get(id)!),
  ),
};

let api: TestApi;
let owner: TestUser;
let written = '';
beforeAll(async () => {
  for (const stream of [process.stdout, process.stderr]) {
    vi.spyOn(stream, 'write').mockImplementation((chunk) => {
      written += String(chunk);
      return true;
    });
  }
  api = await startApi({ payments, logger: new AppLogger({ json: true }) });
  owner = await api.signUp();
});
afterAll(async () => {
  await api.stop();
  vi.restoreAllMocks();
});
beforeEach(() => {
  stripe.problem = undefined;
  payments.createPayment.mockClear();
  payments.fetchPayment.mockClear();
});

const timezone = 'Europe/Copenhagen';
const accountIdOf = (id: string) => `acct_${id.replaceAll('-', '')}`;

/** With one service that has a deposit of 20, and someone who works every morning. */
async function newBusiness() {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: `Paid ${randomUUID().slice(0, 8)}`, timezone, currency: 'EUR' });
  const { id, slug } = created.body as BusinessResponse;
  await connectTestStripe(api.db, id);
  const send = async <T>(method: HttpMethod, path: string, body: object) => {
    const response = await api.call(method, `/businesses/${id}${path}`, owner.token).send(body);
    expect(response.status).toBeLessThan(300);
    return response.body as T;
  };
  const { id: serviceId } = await send<ServiceResponse>('post', '/services', {
    ...{ name: 'Haircut', categoryId: null, description: null, durationMin: 45 },
    ...{ bufferBeforeMin: 0, bufferAfterMin: 0, priceMinor: 8500, currency: 'EUR' },
    payment: { mode: 'deposit', depositMinor: 2000 },
  });
  const person = { name: 'Maren', title: null, membershipId: null, serviceIds: [serviceId] };
  const { id: staffId } = await send<StaffResponse>('post', '/staff', person);
  const hours = weekdays.map((weekday) => ({ weekday, startMin: 540, endMin: 720 }));
  await send('put', `/staff/${staffId}/hours`, { hours });
  await send('put', '/published', { isPublished: true });

  const path = `/public/businesses/${slug}`;
  const day = addDays(dateIn(timezone, new Date()), 7);
  const times = async () => {
    const query = { serviceId, from: day, to: day };
    const response = await api.call('get', `${path}/availability`).query(query);
    return (response.body as AvailabilityResponse).times;
  };
  const [startsAt = ''] = await times();
  const booking = {
    ...{ serviceId, staffId, startsAt, idempotencyKey: randomUUID() },
    customer: { name: 'Freja Secret', email: 'freja.secret@bookly.test', phone: null },
    price: { minor: 8500, dueMinor: 2000, currency: 'EUR' },
  };
  return {
    ...{ id, path, times, startsAt },
    book: (changes: object = {}) =>
      api.call('post', `${path}/appointments`).send({ ...booking, ...changes }),
    get: (paymentId: string | null) => api.call('get', `${path}/payments/${paymentId}`),
    release: (paymentId: string | null) =>
      api.call('post', `${path}/payments/${paymentId}/release`),
    status: async () =>
      (await api.db.withTenant(id, (tx) => tx.appointment.findFirst()))?.status ?? 'none',
  };
}

const codeOf = ({ status, body }: { status: number; body: unknown }) =>
  `${status} ${(body as ErrorResponse).code}`;

it('holds the time and lets the customer pay to the account of the business', async () => {
  const business = await newBusiness();
  const response = await business.book();
  expect(response.status).toBe(201);
  const { paymentId, manageToken } = response.body as BookedResponse;
  // The whole request, so that no name or email slips through to Stripe.
  expect(payments.createPayment.mock.calls).toEqual([
    [
      {
        ...{ accountId: accountIdOf(business.id), amountMinor: 2000, currency: 'EUR' },
        ...{ tenantId: business.id, paymentId },
      },
    ],
  ]);

  const page = await business.get(paymentId);
  expect(page.status).toBe(200);
  const clientSecret = expect.stringMatching(/^pi_.*_secret_x$/) as string;
  // The whole answer: Stripe's script knows this address, so nothing private may be here.
  expect(page.body).toEqual({
    ...{ state: 'open', startsAt: business.startsAt, endsAt: expect.any(String) as string },
    ...{ service: 'Haircut', staff: { name: 'Maren', photoUrl: null } },
    ...{ priceMinor: 8500, dueMinor: 2000, currency: 'EUR' },
    policies: { freeCancellationMin: 1440, customersCanReschedule: true, keepsLatePayment: true },
    expiresInSec: expect.any(Number) as number,
    stripe: { clientSecret, accountId: accountIdOf(business.id) },
  } satisfies PaymentResponse);
  const { expiresInSec } = page.body as PaymentResponse;
  expect(expiresInSec).toBeGreaterThan(570);
  expect(expiresInSec).toBeLessThanOrEqual(600);

  // A double click books and pays once.
  const again = await business.book();
  expect(again.body).toEqual(response.body);
  expect(payments.createPayment).toHaveBeenCalledTimes(1);

  // Paid, but only a webhook may confirm it.
  const intent = [...stripe.payments.values()].at(-1)!;
  stripe.payments.set(intent.id, { ...intent, status: 'succeeded', receivedMinor: 2000 });
  expect((await business.get(paymentId)).body).toMatchObject({ state: 'confirming', stripe: null });
  expect(await business.status()).toBe('held');

  expect(written).toContain('/public/businesses/:slug/payments/:paymentId');
  for (const secret of ['_secret_', manageToken, 'Freja', 'freja.secret']) {
    expect(written).not.toContain(secret);
  }
});

it('keeps the time while Stripe does not answer, and then continues', async () => {
  const business = await newBusiness();
  stripe.problem = new PaymentsError('api_error', 'unavailable');
  expect(codeOf(await business.book())).toBe('503 STRIPE_NOT_AVAILABLE');
  expect(await business.status()).toBe('held');
  stripe.problem = undefined;
  const { paymentId } = (await business.book()).body as BookedResponse;
  expect((await business.get(paymentId)).body).toMatchObject({ state: 'open' });

  stripe.problem = new PaymentsError('api_error', 'unavailable');
  expect(codeOf(await business.get(paymentId))).toBe('503 STRIPE_NOT_AVAILABLE');
});

it('gives the time back when Stripe refuses the payment', async () => {
  const business = await newBusiness();
  stripe.problem = new PaymentsError('amount_too_small', 'refused');
  expect(codeOf(await business.book())).toBe('422 STRIPE_REFUSED');
  expect(await business.status()).toBe('expired');
  expect(await business.times()).toContain(business.startsAt);
});

it('refuses another amount, and a business that cannot take payments', async () => {
  const business = await newBusiness();
  // As from a page that was opened before there was a deposit.
  const old = { price: { minor: 8500, currency: 'EUR' } };
  expect(codeOf(await business.book(old))).toBe('409 PRICE_CHANGED');
  await api.db.withTenant(business.id, (tx) =>
    tx.tenant.updateMany({ data: { stripeAccountStatus: 'refused' } }),
  );
  expect(codeOf(await business.book())).toBe('409 PAYMENTS_NOT_READY');
  expect(await business.status()).toBe('none');
  expect(payments.createPayment).not.toHaveBeenCalled();
});

it('lets the customer give the time back, again and again', async () => {
  const business = await newBusiness();
  const { paymentId } = (await business.book()).body as BookedResponse;
  for (let time = 0; time < 2; time++) {
    expect((await business.release(paymentId)).status).toBe(204);
  }
  expect(await business.times()).toContain(business.startsAt);
  expect((await business.get(paymentId)).body).toMatchObject({
    ...{ state: 'expired', expiresInSec: 0, stripe: null },
  });
});

it('finds only payments of this business', async () => {
  const [business, other] = [await newBusiness(), await newBusiness()];
  const { paymentId } = (await other.book()).body as BookedResponse;
  for (const id of [paymentId, randomUUID()]) {
    expect(codeOf(await business.get(id))).toBe('404 PAYMENT_NOT_FOUND');
    expect(codeOf(await business.release(id))).toBe('404 PAYMENT_NOT_FOUND');
  }
  expect(codeOf(await business.get('x'))).toBe('400 INVALID_INPUT');
  expect(await other.status()).toBe('held');
});
