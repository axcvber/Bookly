import { z } from 'zod';

const overlapsSchema = z.object({
  count: z.int(),
  /** Of exactly this list. Send it back to save anyway. */
  key: z.string(),
  /** Of the business, to show the times. */
  timezone: z.string(),
  /** The first ones, in order. */
  first: z.array(
    z.object({
      startsAt: z.string(),
      endsAt: z.string(),
      service: z.string(),
      customer: z.string(),
      staff: z.string(),
    }),
  ),
});
/** Appointments that a change of the schedule would leave outside the working time. */
export type Overlaps = z.output<typeof overlapsSchema>;

/** Every error response of the API has this shape. */
export const errorResponseSchema = z.object({
  /** Stable, for code to switch on. */
  code: z.string(),
  /** For people. */
  message: z.string(),
  /** Which fields are wrong. Only for invalid input. */
  issues: z.array(z.string()).optional(),
  /** When it is worth trying again, after too many requests. */
  retryAfterSec: z.int().optional(),
  /** Which appointments a new schedule leaves outside. Only for owners and admins. */
  overlaps: overlapsSchema.optional(),
});
export type ErrorResponse = z.output<typeof errorResponseSchema>;

export const healthResponseSchema = z.object({ status: z.literal('ok') });
export type HealthResponse = z.output<typeof healthResponseSchema>;

/** Lower case, because that is how emails are stored and compared. */
export const emailSchema = z.email().max(254).toLowerCase();

export const memberRoleSchema = z.enum(['owner', 'admin', 'staff']);

/** An ID in an address, such as /members/:memberId. */
export const idSchema = z.uuid();
