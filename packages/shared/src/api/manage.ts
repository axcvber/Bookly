import { z } from 'zod';
import { policySnapshotSchema } from './appointments.js';

// For whoever has the link of an appointment. Never add the name, email or phone of
// the customer: people can book with the email of someone else, and would learn
// what is saved about them.

export const managedStateSchema = z.enum(['upcoming', 'held', 'cancelled', 'expired', 'over']);
export type ManagedState = z.output<typeof managedStateSchema>;

export const manageResponseSchema = z.object({
  /** `over` from the start on, and also for a no-show. */
  state: managedStateSchema,
  startsAt: z.string(),
  endsAt: z.string(),
  service: z.string(),
  staff: z.object({ id: z.uuid(), name: z.string(), photoUrl: z.string().nullable() }),
  priceMinor: z.int(),
  /** The part of the price that was paid online. */
  paidMinor: z.int(),
  currency: z.string(),
  /** From the time of booking. */
  policies: policySnapshotSchema,
  /** The last moment to cancel for free, and to move it at all. */
  freeUntil: z.string(),
  /** Whether that moment is still to come. */
  isFree: z.boolean(),
  canCancel: z.boolean(),
  canMove: z.boolean(),
  /** Who can take it over, in the order of the business. Without the current person if they cannot. */
  staffChoices: z.array(
    z.object({ id: z.uuid(), name: z.string(), photoUrl: z.string().nullable() }),
  ),
  business: z.object({
    name: z.string(),
    slug: z.string(),
    address: z.string().nullable(),
    phone: z.string().nullable(),
    contactEmail: z.string().nullable(),
    accentColor: z.string().nullable(),
    logoUrl: z.string().nullable(),
    coverUrl: z.string().nullable(),
    timezone: z.string(),
    /** The dates that can be booked, where the business is. */
    today: z.string(),
    lastDay: z.string(),
  }),
});
export type ManageResponse = z.output<typeof manageResponseSchema>;

export const moveAppointmentSchema = z.object({
  startsAt: z.iso.datetime({ offset: true }).meta({ example: '2026-12-28T09:00:00Z' }),
  staffId: z.uuid(),
});
export type MoveAppointmentInput = z.output<typeof moveAppointmentSchema>;
