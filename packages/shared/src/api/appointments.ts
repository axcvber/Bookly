import { z } from 'zod';
import { emailSchema } from './common.js';
import { currencySchema, optional, phoneSchema } from './businesses.js';
import { policiesSchema } from './policies.js';

/** What a customer enters to book. */
export const bookingSchema = z.object({
  serviceId: z.uuid(),
  /** Null for "any available". */
  staffId: z.uuid().nullable(),
  startsAt: z.iso.datetime({ offset: true }).meta({ example: '2026-12-28T09:00:00Z' }),
  customer: z.object({
    name: z.string().trim().min(1).max(100),
    email: emailSchema,
    phone: optional(phoneSchema),
  }),
  /** What the customer saw. Nobody is booked for another price. */
  price: z.object({ minor: z.int().min(0), currency: currencySchema }),
  /** New for every booking, and the same when the request is sent again. */
  idempotencyKey: z.uuid(),
});
export type BookingInput = z.output<typeof bookingSchema>;

/** Copied onto each appointment, so later changes do not affect it. */
export const policySnapshotSchema = policiesSchema.pick({
  freeCancellationMin: true,
  customersCanReschedule: true,
});
export type PolicySnapshot = z.output<typeof policySnapshotSchema>;
