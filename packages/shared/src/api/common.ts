import { z } from 'zod';

/** Every error response of the API has this shape. */
export const errorResponseSchema = z.object({
  /** Stable, for code to switch on. */
  code: z.string(),
  /** For people. */
  message: z.string(),
  /** Which fields are wrong. Only for invalid input. */
  issues: z.array(z.string()).optional(),
});
export type ErrorResponse = z.output<typeof errorResponseSchema>;

export const healthResponseSchema = z.object({ status: z.literal('ok') });
export type HealthResponse = z.output<typeof healthResponseSchema>;

/** Lower case, because that is how emails are stored and compared. */
export const emailSchema = z.email().max(254).toLowerCase();

export const memberRoleSchema = z.enum(['owner', 'admin', 'staff']);

/** An ID in an address, such as /members/:memberId. */
export const idSchema = z.uuid();
