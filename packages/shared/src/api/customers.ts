import { z } from 'zod';
import { manualCustomerSchema } from './appointments.js';
import { optional } from './businesses.js';
import { calendarStatusSchema } from './calendar.js';
import { notificationTypeSchema } from './notifications.js';

/** What is left of the name of someone who was erased. */
export const ERASED_CUSTOMER_NAME = 'Erased customer';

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

export const customerListSchema = z.object({
  /** Empty for everyone. */
  query: z.string().trim().max(100),
  offset: z.int().min(0).max(1_000_000).default(0),
});
export type CustomerListInput = z.output<typeof customerListSchema>;

export const customerListResponseSchema = z.object({
  timezone: z.string(),
  /** The date where the business is. */
  today: z.string(),
  customers: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      email: z.string().nullable(),
      phone: z.string().nullable(),
      /** When the next appointment starts, and the last one that took place. */
      nextAt: z.string().nullable(),
      lastAt: z.string().nullable(),
      noShows: z.int(),
    }),
  ),
  hasMore: z.boolean(),
});
export type CustomerListResponse = z.output<typeof customerListResponseSchema>;

const customerAppointmentSchema = z.object({
  id: z.uuid(),
  status: calendarStatusSchema,
  startsAt: z.string(),
  endsAt: z.string(),
  service: z.string(),
  staffId: z.uuid(),
  staff: z.string(),
  priceMinor: z.int(),
  /** The part of the price that was paid online. */
  paidMinor: z.int(),
  currency: z.string(),
});
export type CustomerAppointment = z.output<typeof customerAppointmentSchema>;

export const customerResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  notes: z.string().nullable(),
  /** When they first booked. */
  createdAt: z.string(),
  timezone: z.string(),
  today: z.string(),
  counts: z.object({ appointments: z.int(), cancelled: z.int(), noShows: z.int() }),
  /** Held, or confirmed and not over. They are in the way of erasing. The next one first. */
  upcoming: z.array(customerAppointmentSchema),
  /** Over or cancelled, the latest first. Not all of them if there are many. */
  past: z.array(customerAppointmentSchema),
  hasMorePast: z.boolean(),
});
export type CustomerResponse = z.output<typeof customerResponseSchema>;

export const updateCustomerSchema = manualCustomerSchema;
export type UpdateCustomerInput = z.output<typeof updateCustomerSchema>;

export const MAX_NOTES_LENGTH = 2000;
export const customerNotesSchema = z.object({
  notes: optional(z.string().trim().max(MAX_NOTES_LENGTH)),
});
export type CustomerNotesInput = z.output<typeof customerNotesSchema>;

/** Everything about one customer, for a request to see their data. Never who of the team did what. */
export const customerExportSchema = z.object({
  exportedAt: z.string(),
  business: z.object({ name: z.string(), timezone: z.string() }),
  customer: z.object({
    name: z.string(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    notes: z.string().nullable(),
    createdAt: z.string(),
  }),
  appointments: z.array(
    z.object({
      status: z.enum([...calendarStatusSchema.options, 'expired']),
      service: z.string(),
      staff: z.string(),
      startsAt: z.string(),
      endsAt: z.string(),
      /** In the smallest unit of the currency, such as cents. */
      priceMinor: z.int(),
      /** The part of it that was paid online. */
      paidMinor: z.int(),
      currency: z.string(),
      /** How it was booked. */
      bookedVia: z.enum(['page', 'assistant', 'dashboard']),
      history: z.array(
        z.object({
          at: z.string(),
          what: z.string(),
          by: z.enum(['customer', 'business', 'system']),
          /** Only when it was moved. */
          movedFrom: z.string().optional(),
          movedTo: z.string().optional(),
        }),
      ),
      emails: z.array(
        z.object({
          type: notificationTypeSchema,
          status: z.enum(['sent', 'planned', 'not_sent']),
          /** When it was sent, or will be. */
          at: z.string().nullable(),
        }),
      ),
    }),
  ),
});
export type CustomerExport = z.output<typeof customerExportSchema>;
