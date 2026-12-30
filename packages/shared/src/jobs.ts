import { z } from 'zod';

// Jobs that the API adds and the worker runs. What has to be done is in the database;
// a job only says which row to look at.

export const STRIPE_EVENTS_QUEUE = 'stripe-events';
export const PROCESS_STRIPE_EVENT = 'process';

const eventIdSchema = z.string().regex(/^[A-Za-z0-9_]{1,255}$/);

export const stripeEventJobSchema = z.object({ eventId: eventIdSchema });
export type StripeEventJob = z.output<typeof stripeEventJobSchema>;

/**
 * A "thin" event of Stripe: what changed, not how. The formats are strict, because the
 * values are stored and logged.
 */
export const stripeEventSchema = z
  .object({
    object: z.literal('v2.core.event'),
    id: eventIdSchema,
    // Some have brackets, such as v2.core.account[requirements].updated.
    type: z.string().regex(/^[a-z0-9_.[\]]{1,200}$/),
    // The connected account.
    context: z
      .string()
      .regex(/^[A-Za-z0-9_/]{1,255}$/)
      .nullish(),
    related_object: z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,255}$/) }).nullish(),
  })
  .transform(({ id, type, context, related_object }) => ({
    ...{ id, type, accountId: context ?? null, objectId: related_object?.id ?? null },
  }));

/** What Stripe gets as an answer. It only looks at the status. */
export const webhookResponseSchema = z.object({ received: z.literal(true) });
export type WebhookResponse = z.output<typeof webhookResponseSchema>;
