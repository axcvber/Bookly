import { z } from 'zod';

/** They divide an hour, so that every hour offers the same start times. */
export const slotIntervals = [5, 10, 15, 20, 30, 60] as const;

const WEEK = 7 * 24 * 60;

/** How customers may book. People of the business can do more by hand. */
export const policiesSchema = z.object({
  /** Appointments start at multiples of this, counted from the full hour. */
  slotIntervalMin: z.literal(slotIntervals),
  /** How long before the start customers have to book. */
  minNoticeMin: z.int().min(0).max(WEEK),
  /** Calendar days of the business. Today is day 0. */
  maxDaysAhead: z.int().min(7).max(365),
  /** Until how long before the start they can cancel for free, or move it. */
  freeCancellationMin: z.int().min(0).max(WEEK),
  /** Whether they can move it at all. */
  customersCanReschedule: z.boolean(),
  /** Whether the business keeps what was paid online when they cancel later than that. */
  keepsLatePayment: z.boolean(),
});
export type Policies = z.output<typeof policiesSchema>;
