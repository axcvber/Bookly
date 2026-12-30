import { randomUUID } from 'node:crypto';
import type { ClaimedStripeEvent } from '@bookly/db';
import { loadTestEnv, openTestDatabase } from '@bookly/db/testing';
import { connectPaymentAccount, createBusiness, getPaymentAccount } from '@bookly/domain';
import { PaymentsError, type PaymentAccountState, type Payments } from '@bookly/payments';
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
