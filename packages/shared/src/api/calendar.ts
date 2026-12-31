import { z } from 'zod';
import { countDays } from '../dates.js';
import { dateSchema } from './schedules.js';

const MAX_DAYS = 7;

/** From the address, so everything is text. */
export const calendarQuerySchema = z
  .object({
    from: dateSchema,
    /** The last day, not the day after. */
    to: dateSchema,
    /** Only this person. Left out for everyone. */
    staffId: z.uuid().optional(),
  })
  .refine(
    ({ from, to }) => {
      const days = countDays(from, to);
      return days >= 1 && days <= MAX_DAYS;
    },
    { path: ['to'], message: `has to be from the first day to ${MAX_DAYS - 1} days later` },
  );
export type CalendarQuery = z.output<typeof calendarQuerySchema>;

/** Without `expired`: nothing took place, and the time is free again. */
export const calendarStatusSchema = z.enum([
  'held',
  'confirmed',
  'completed',
  'cancelled',
  'no_show',
]);
export type CalendarStatus = z.output<typeof calendarStatusSchema>;

export const calendarResponseSchema = z.object({
  timezone: z.string(),
  /** The date where the business is. */
  today: z.string(),
  /**
   * In the order of the calendar, then archived people with appointments in these days.
   * People with the role staff only get themselves.
   */
  staff: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      photoUrl: z.string().nullable(),
      active: z.boolean(),
    }),
  ),
  appointments: z.array(
    z.object({
      id: z.uuid(),
      staffId: z.uuid(),
      status: calendarStatusSchema,
      startsAt: z.string(),
      endsAt: z.string(),
      /** With the buffers. */
      blockedFrom: z.string(),
      blockedTo: z.string(),
      /** Only while it is held. */
      holdExpiresAt: z.string().nullable(),
      serviceId: z.uuid(),
      service: z.string(),
      priceMinor: z.int(),
      /** The part of the price that the customer has paid online. */
      paidMinor: z.int(),
      currency: z.string(),
      customer: z.object({
        /** For the page about them. Left out for people with the role staff, and once erased. */
        id: z.uuid().optional(),
        name: z.string(),
        phone: z.string().nullable(),
        /** Whether they get emails from us. */
        hasEmail: z.boolean(),
        /** Left out for people with the role staff. */
        email: z.string().nullable().optional(),
      }),
    }),
  ),
  /** What is approved. Never with a reason: it can say something about someone's health. */
  timeOff: z.array(
    z.object({
      /** Null for a holiday of the whole business. */
      staffId: z.uuid().nullable(),
      startsOn: z.string(),
      endsOn: z.string(),
      startMin: z.int().nullable(),
      endMin: z.int().nullable(),
    }),
  ),
  /** From the first start to the last end of work on these days. Null if nobody works. */
  hours: z.object({ startMin: z.int(), endMin: z.int() }).nullable(),
});
export type CalendarResponse = z.output<typeof calendarResponseSchema>;

/** Lets a browser hear that the calendar of one business changed. Never what changed. */
export const livePassResponseSchema = z.object({
  token: z.string(),
  channel: z.string(),
  /** Not a moment: the clock of the browser can be wrong. */
  expiresInSec: z.int().positive(),
});
export type LivePassResponse = z.output<typeof livePassResponseSchema>;
