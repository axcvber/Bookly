import { z } from 'zod';
import { countDays } from '../dates.js';
import { emailSchema } from './common.js';
import { currencySchema, optional, phoneSchema } from './businesses.js';
import { policiesSchema } from './policies.js';
import { dateSchema, END_OF_DAY } from './schedules.js';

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

// What the people of a business do by hand, in the calendar.

/** On the clock of the business. The API knows which moment that is. */
const localTimeFields = {
  date: dateSchema,
  /** Minutes after midnight. */
  startMin: z
    .int()
    .min(0)
    .max(END_OF_DAY - 1),
  /** Whether it may be outside the working time of the person. */
  isOutsideAccepted: z.boolean().default(false),
};

const newCustomerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  /** A known one means the customer who is saved with it. */
  email: optional(emailSchema),
  phone: optional(phoneSchema),
});

export const manualBookingSchema = z.object({
  serviceId: z.uuid(),
  staffId: z.uuid(),
  ...localTimeFields,
  /** Someone who is saved, or someone new. */
  customer: z.union([z.strictObject({ id: z.uuid() }), newCustomerSchema]),
  price: z.object({ minor: z.int().min(0), currency: currencySchema }),
  idempotencyKey: z.uuid(),
});
export type ManualBookingInput = z.output<typeof manualBookingSchema>;
export const manualCustomerSchema = newCustomerSchema;

export const manualMoveSchema = z.object({ staffId: z.uuid(), ...localTimeFields });
export type ManualMoveInput = z.output<typeof manualMoveSchema>;

export const manualBookingResponseSchema = z.object({ id: z.uuid() });
export type ManualBookingResponse = z.output<typeof manualBookingResponseSchema>;

/** Free times for a new appointment of a service, or for one that moves. */
export const manualTimesQuerySchema = z
  .object({
    serviceId: z.uuid().optional(),
    appointmentId: z.uuid().optional(),
    staffId: z.uuid(),
    from: dateSchema,
    /** The last day, not the day after. */
    to: dateSchema,
  })
  .refine(
    ({ serviceId, appointmentId }) => (serviceId === undefined) !== (appointmentId === undefined),
    {
      path: ['serviceId'],
      message: 'or appointmentId is needed, and not both',
    },
  )
  .refine(({ from, to }) => countDays(from, to) >= 1 && countDays(from, to) <= 14, {
    path: ['to'],
    message: 'has to be from the first day to 13 days later',
  });
export type ManualTimesQuery = z.output<typeof manualTimesQuerySchema>;

/** For the form. People with the role staff only get themselves. */
export const bookingChoicesResponseSchema = z.object({
  currency: z.string(),
  services: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      durationMin: z.int(),
      priceMinor: z.int(),
      staffIds: z.array(z.uuid()),
    }),
  ),
  /** In the order of the calendar. */
  staff: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type BookingChoicesResponse = z.output<typeof bookingChoicesResponseSchema>;

export const customerSearchSchema = z.object({ query: z.string().trim().min(2).max(100) });
export type CustomerSearchInput = z.output<typeof customerSearchSchema>;

export const customerSearchResponseSchema = z.object({
  customers: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      phone: z.string().nullable(),
      /** Left out for people with the role staff. */
      email: z.string().nullable().optional(),
    }),
  ),
});
export type CustomerSearchResponse = z.output<typeof customerSearchResponseSchema>;
