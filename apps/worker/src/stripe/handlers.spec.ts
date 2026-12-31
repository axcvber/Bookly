import { randomUUID } from 'node:crypto';
import type { ClaimedStripeEvent } from '@bookly/db';
import { addTestAppointment, loadTestEnv, openTestDatabase } from '@bookly/db/testing';
import { connectPaymentAccount, createBusiness, getPaymentAccount } from '@bookly/domain';
import {
  PaymentsError,
  type PaymentAccountState,
  type Payments,
  type PaymentState,
} from '@bookly/payments';
import { Logger } from '@nestjs/common';
import { createHandlers } from './handlers.js';

loadTestEnv();
const { db, createUser, cleanUp } = openTestDatabase();
const users: string[] = [];
afterAll(() => cleanUp(users));

const newId = () => `acct_${randomUUID().replaceAll('-', '')}`;
const incomplete = (id: string): PaymentAccountState => ({
  ...{ id, isClosed: false, cardPayments: 'restricted', payouts: 'restricted' },
  waitsForOwner: true,
});

/** A business that has connected an account, which is not ready yet. */
async function newBusiness() {
  const userId = await createUser();
  users.push(userId);
  const input = { name: 'Worker', timezone: 'UTC', currency: 'EUR' };
  const user = { id: userId, email: 'owner@bookly.test' };
  const { id: tenantId } = await createBusiness(db, user, input);
  const accountId = newId();
  const before = { accountId: null, country: null };
  const actor = { tenantId, userId };
  await connectPaymentAccount(db, actor, before, incomplete(accountId), new Date(0));
  const status = async () => (await getPaymentAccount(db, tenantId)).status;
  return { accountId, status };
}

const CAPABILITY = 'v2.core.account[configuration.merchant].capability_status_updated';
function handle(fetchAccount: Payments['fetchAccount'], type: string, objectId: string | null) {
  const notExpected = () => Promise.reject(new Error('not expected'));
  const payments = {
    ...{ createAccount: notExpected, createOnboardingLink: notExpected, fetchAccount },
    ...{ createPayment: notExpected, fetchPayment: notExpected },
  };
  const handler = createHandlers(db, payments).billing.get(type);
  if (!handler) throw new Error(`No handler for ${type}`);
  const event: ClaimedStripeEvent = {
    ...{ id: 'evt_1', source: 'billing', type, accountId: null, objectId, attempt: 1 },
  };
  return handler(event);
}
const ready = (id: string) =>
  Promise.resolve({
    ...{ id, isClosed: false, cardPayments: 'active' as const, payouts: 'active' as const },
    waitsForOwner: false,
  });

it.each([CAPABILITY, 'v2.core.account[requirements].updated', 'v2.core.account.closed'])(
  'asks Stripe after %s, and changes only this business',
  async (type) => {
    const [business, other] = [await newBusiness(), await newBusiness()];
    await handle(ready, type, business.accountId);
    // Stripe may send it twice.
    await handle(ready, type, business.accountId);
    expect(await business.status()).toBe('ready');
    expect(await other.status()).toBe('incomplete');
  },
);

it('ignores an account that no business has, without asking Stripe', async () => {
  const fetchAccount = vi.fn(ready);
  await handle(fetchAccount, CAPABILITY, newId());
  await handle(fetchAccount, CAPABILITY, null);
  expect(fetchAccount).not.toHaveBeenCalled();
});

it('closes an account that was disconnected, but not when only our key fails', async () => {
  const business = await newBusiness();
  const noAccess = () => Promise.reject(new PaymentsError('forbidden', 'no_access'));
  await expect(handle(noAccess, CAPABILITY, business.accountId)).rejects.toThrow(PaymentsError);
  expect(await business.status()).toBe('incomplete');
  const DISCONNECTED = 'v2.core.account.disconnected';
  const offline = () => Promise.reject(new PaymentsError('api_error', 'unavailable'));
  await expect(handle(offline, DISCONNECTED, business.accountId)).rejects.toThrow(PaymentsError);
  expect(await business.status()).toBe('incomplete');
  await handle(noAccess, DISCONNECTED, business.accountId);
  expect(await business.status()).toBe('closed');
});

describe('a payment that succeeded', () => {
  const TYPE = 'v1.payment_intent.succeeded';

  /** A customer has booked and paid, and Stripe says so. */
  async function heldAppointment() {
    const userId = await createUser();
    users.push(userId);
    const input = { name: 'Worker', timezone: 'UTC', currency: 'EUR' };
    const user = { id: userId, email: 'owner@bookly.test' };
    const { id: tenantId } = await createBusiness(db, user, input);
    const accountId = newId();
    const intentId = `pi_${randomUUID().replaceAll('-', '')}`;
    // Far away, so that a worker on the same database leaves it alone.
    const [startsAt, endsAt] = ['2098-06-10T09:00:00Z', '2098-06-10T10:00:00Z'].map(
      (time) => new Date(time),
    ) as [Date, Date];
    const { id: staffId } = await db.withTenant(tenantId, (tx) =>
      tx.staff.create({ data: { tenantId, name: 'Maren', position: 1 } }),
    );
    const { id } = await addTestAppointment(db, {
      ...{ tenantId, staffId, status: 'held', startsAt, endsAt },
    });
    const { id: paymentId } = await db.withTenant(tenantId, (tx) =>
      tx.payment.create({
        data: {
          ...{ tenantId, appointmentId: id, stripeAccountId: accountId, currency: 'EUR' },
          ...{ stripePaymentIntentId: intentId, amountMinor: 2000 },
        },
      }),
    );
    const state: PaymentState = {
      ...{ id: intentId, status: 'succeeded', amountMinor: 2000, receivedMinor: 2000 },
      ...{ currency: 'EUR', clientSecret: 'secret', tenantId, paymentId },
    };
    const status = async () =>
      (await db.withTenant(tenantId, (tx) => tx.appointment.findUnique({ where: { id } })))?.status;
    return { accountId, state, status };
  }

  function receive(accountId: string, fetchPayment: Payments['fetchPayment']) {
    const notExpected = () => Promise.reject(new Error('not expected'));
    const payments = {
      ...{ createAccount: notExpected, createOnboardingLink: notExpected },
      ...{ fetchAccount: notExpected, createPayment: notExpected, fetchPayment },
    };
    const handler = createHandlers(db, payments).connect.get(TYPE);
    const event: ClaimedStripeEvent = {
      ...{ id: 'evt_1', source: 'connect', type: TYPE, accountId, objectId: 'pi_1', attempt: 1 },
    };
    return handler?.(event);
  }

  it('confirms the appointment, with what Stripe says and not the event', async () => {
    const { accountId, state, status } = await heldAppointment();
    const fetchPayment = vi.fn<Payments['fetchPayment']>(() => Promise.resolve(state));
    const offline = () => Promise.reject(new PaymentsError('api_error', 'unavailable'));
    await expect(receive(accountId, offline)).rejects.toThrow(PaymentsError);
    expect(await status()).toBe('held');
    await receive(accountId, () => Promise.resolve({ ...state, status: 'waiting' }));
    expect(await status()).toBe('held');
    await receive(accountId, fetchPayment);
    await receive(accountId, fetchPayment);
    expect(fetchPayment).toHaveBeenCalledWith('pi_1', accountId);
    expect(await status()).toBe('confirmed');
  });

  it('does nothing for payments that are not ours, and reports one that differs', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { accountId, state, status } = await heldAppointment();
    for (const change of [
      { tenantId: null, paymentId: null },
      { tenantId: 'x', paymentId: 'x' },
      { tenantId: randomUUID() },
      { paymentId: randomUUID() },
    ]) {
      await receive(accountId, () => Promise.resolve({ ...state, ...change }));
    }
    expect(error).not.toHaveBeenCalled();
    await receive(accountId, () => Promise.resolve({ ...state, receivedMinor: 100 }));
    await receive('acct_other', () => Promise.resolve(state));
    expect(error).toHaveBeenCalledTimes(2);
    expect(await status()).toBe('held');
    vi.restoreAllMocks();
  });
});
