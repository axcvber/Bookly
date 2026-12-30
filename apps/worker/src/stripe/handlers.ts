import type { ClaimedStripeEvent, StripeEventSource } from '@bookly/db';

/**
 * Does what an event asks for. It must be safe to repeat, because after a crash it runs
 * again, and events can come twice or in another order. So it first fetches the current
 * object from Stripe, outside of any transaction. If it throws, it is tried again later.
 */
export type StripeHandler = (event: ClaimedStripeEvent) => Promise<void>;

/** By type, such as `v1.account.updated`. All others are ignored. */
export type StripeHandlers = Record<StripeEventSource, ReadonlyMap<string, StripeHandler>>;

export const STRIPE_HANDLERS = Symbol('STRIPE_HANDLERS');

/** Accounts come in step 5.2, payments in 5.3 and subscriptions in 5.6. */
export const handlers: StripeHandlers = { connect: new Map(), billing: new Map() };
