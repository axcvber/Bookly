import type { ClaimedStripeEvent, Database, StripeEventSource } from '@bookly/db';
import { savePaymentAccountState } from '@bookly/domain';
import { PaymentsError, type PaymentAccountState, type Payments } from '@bookly/payments';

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

/** Payments come in step 5.3 and subscriptions in 5.6. */
export function createHandlers(db: Database, payments: Payments): StripeHandlers {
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

  return {
    connect: new Map(),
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
