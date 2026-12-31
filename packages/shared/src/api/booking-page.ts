import { z } from 'zod';
import { countDays } from '../dates.js';
import { policySnapshotSchema } from './appointments.js';
import { dateSchema } from './schedules.js';

// Everything here is public. Never add logins, reasons for busy times or anything
// about customers.

export const bookingPageResponseSchema = z.object({
  name: z.string(),
  slug: z.string(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  contactEmail: z.string().nullable(),
  accentColor: z.string().nullable(),
  logoUrl: z.string().nullable(),
  coverUrl: z.string().nullable(),
  timezone: z.string(),
  currency: z.string(),
  policies: policySnapshotSchema,
  /** The dates that can be booked, where the business is. */
  today: z.string(),
  lastDay: z.string(),
  categories: z.array(z.object({ id: z.uuid(), name: z.string() })),
  /** Only what someone offers, in the order of the business. */
  services: z.array(
    z.object({
      id: z.uuid(),
      categoryId: z.uuid().nullable(),
      name: z.string(),
      description: z.string().nullable(),
      durationMin: z.int(),
      priceMinor: z.int(),
      /** The part of the price that is paid online when booking. */
      dueMinor: z.int(),
      staffIds: z.array(z.uuid()),
    }),
  ),
  staff: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      title: z.string().nullable(),
      photoUrl: z.string().nullable(),
    }),
  ),
});
export type BookingPageResponse = z.output<typeof bookingPageResponseSchema>;

const MAX_DAYS = 14;

const rangeFields = {
  /** Left out for "any available". */
  staffId: z.uuid().optional(),
  from: dateSchema,
  /** The last day, not the day after. */
  to: dateSchema,
};
const isShort = ({ from, to }: { from: string; to: string }) => {
  const days = countDays(from, to);
  return days >= 1 && days <= MAX_DAYS;
};
const tooLong = {
  path: ['to'],
  message: `has to be from the first day to ${MAX_DAYS - 1} days later`,
};

/** From the address, so everything is text. */
export const availabilityQuerySchema = z
  .object({ serviceId: z.uuid(), ...rangeFields })
  .refine(isShort, tooLong);
export type AvailabilityInput = z.output<typeof availabilityQuerySchema>;

/** For an appointment that moves: its service is known. */
export const moveAvailabilityQuerySchema = z
  .object({ ...rangeFields, staffId: z.uuid() })
  .refine(isShort, tooLong);
export type MoveAvailabilityInput = z.output<typeof moveAvailabilityQuerySchema>;

export const availabilityResponseSchema = z.object({
  /** Start times in UTC, in order. */
  times: z.array(z.string()),
  /** When there are none: the next date that has some, if there is one. */
  nextDate: z.string().nullable(),
});
export type AvailabilityResponse = z.output<typeof availabilityResponseSchema>;

/** What was booked, for the confirmation. */
export const bookedResponseSchema = z.object({
  startsAt: z.string(),
  endsAt: z.string(),
  service: z.string(),
  staff: z.object({ name: z.string(), photoUrl: z.string().nullable() }),
  priceMinor: z.int(),
  currency: z.string(),
  /** What has to be paid online first. Null when it is already booked. */
  paymentId: z.uuid().nullable(),
  /** For the link with which the customer manages it. A secret: never log it. */
  manageToken: z.string(),
});
export type BookedResponse = z.output<typeof bookedResponseSchema>;

export const paymentStateSchema = z.enum([
  /** The time is held, and the customer can pay. */
  'open',
  /** Paid, but we have not heard it from Stripe yet. */
  'confirming',
  'booked',
  /** Not paid in time, or given up. Nothing was booked. */
  'expired',
  /** Paid too late: the time is gone. */
  'not_booked',
  /** It was booked, and is cancelled or over by now. */
  'closed',
]);
export type PaymentPageState = z.output<typeof paymentStateSchema>;

/**
 * For whoever has the address of the page where a customer pays. Never add the customer or
 * the link of the appointment: Stripe's script knows this address, too.
 */
export const paymentResponseSchema = z.object({
  state: paymentStateSchema,
  startsAt: z.string(),
  endsAt: z.string(),
  service: z.string(),
  staff: z.object({ name: z.string(), photoUrl: z.string().nullable() }),
  priceMinor: z.int(),
  dueMinor: z.int(),
  currency: z.string(),
  /** From the time of booking. */
  policies: policySnapshotSchema,
  /** Not a moment: the clock of the browser can be wrong. 0 when it is over. */
  expiresInSec: z.int().min(0),
  /** Only while it is open. With the secret a browser can pay: never log it. */
  stripe: z.object({ clientSecret: z.string(), accountId: z.string() }).nullable(),
});
export type PaymentResponse = z.output<typeof paymentResponseSchema>;
