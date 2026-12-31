import type { ClaimedStripeEvent, Database, StripeEventSource } from '@bookly/db';
import { receivePayment, savePaymentAccountState } from '@bookly/domain';
import { PaymentsError, type PaymentAccountState, type Payments } from '@bookly/payments';
import { idSchema } from '@bookly/shared';
import { Logger } from '@nestjs/common';

/**
 * Does what an event asks for. It must be safe to repeat, because after a crash it runs
 * again, and events can come twice or in another order. So it first fetches the current
 * object from Stripe, outside of any transaction. If it throws, it is tried again later.
 */
export type StripeHandler = (event: ClaimedStripeEvent) => Promise<void>;

/** By type, such as `v1.customer.subscription.updated`. All others are ignored. */
export type StripeHandlers = Record<StripeEventSource, ReadonlyMap<string, StripeHandler>>;

export const STRIPE_HANDLERS = Symbol('STRIPE_HANDLERS');

const DISCONNECTED = 'v2.core.account.disconnected';

/** Subscriptions come in step 5.6. */
export function createHandlers(db: Database, payments: Payments): StripeHandlers {
  const logger = new Logger('StripeHandlers');

  const fetchAccount = async (id: string, type: string): Promise<PaymentAccountState> => {
    try {
      return await payments.fetchAccount(id);
    } catch (error) {
      // Without this event it could also be our key that lost its rights, and then no
      // business may lose its account.
      const isGone = error instanceof PaymentsError && error.kind === 'no_access';
      if (!isGone || type !== DISCONNECTED) throw error;
      return { id, isClosed: true, cardPayments: null, payouts: null, waitsForOwner: false };
    }
  };

  const updateAccount: StripeHandler = async ({ type, objectId }) => {
    if (!objectId) return;
    const tenantId = await db.findTenantIdByStripeAccount(objectId);
    // For example the one of two that was never used.
    if (!tenantId) return;
    // From before the question, because the answer is at least as new as that.
    const askedAt = new Date();
    await savePaymentAccountState(db, tenantId, await fetchAccount(objectId, type), askedAt);
  };

  const confirmPayment: StripeHandler = async ({ objectId, accountId }) => {
    if (!objectId || !accountId) return;
    const payment = await payments.fetchPayment(objectId, accountId);
    const tenantId = idSchema.safeParse(payment.tenantId).data;
    const paymentId = idSchema.safeParse(payment.paymentId).data;
    // The business also takes payments without Bookly.
    if (!tenantId || !paymentId || payment.status !== 'succeeded') return;
    const { receivedMinor, currency } = payment;
    const outcome = await receivePayment(
      db,
      { tenantId, paymentId, now: new Date() },
      { stripePaymentIntentId: payment.id, stripeAccountId: accountId, receivedMinor, currency },
    );
    if (outcome === 'not_booked') {
      logger.error(`The payment ${paymentId} was made, but its appointment is not possible`);
    } else if (outcome === 'different') {
      logger.error(`The payment ${paymentId} is not what was asked for`);
    }
  };

  return {
    connect: new Map([['v1.payment_intent.succeeded', confirmPayment]]),
    // Stripe sends these to our own account, although they are about the ones of businesses.
    billing: new Map(
      [
        'v2.core.account[configuration.merchant].capability_status_updated',
        'v2.core.account[requirements].updated',
        'v2.core.account.closed',
        DISCONNECTED,
      ].map((type) => [type, updateAccount]),
    ),
  };
}
