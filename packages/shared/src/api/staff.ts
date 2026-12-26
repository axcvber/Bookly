import { z } from 'zod';
import { optional } from './businesses.js';

/** The whole profile, as its form sends it. */
export const saveStaffSchema = z.object({
  /** Public. */
  name: z.string().trim().min(1).max(100),
  /** Public, such as "Senior stylist". */
  title: optional(z.string().trim().max(100)),
  /** The login of this person: a member of the team, or null. */
  membershipId: optional(z.uuid()),
  /** What this person offers. Archived services keep what they had. */
  serviceIds: z.array(z.uuid()).max(500),
});
export type SaveStaffInput = z.output<typeof saveStaffSchema>;

export const setBookableSchema = z.object({ bookable: z.boolean() });
export type SetBookableInput = z.output<typeof setBookableSchema>;

export const staffResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  title: z.string().nullable(),
  photoUrl: z.string().nullable(),
  membershipId: z.uuid().nullable(),
  /** Whether customers can book them online. */
  bookable: z.boolean(),
  /** False means archived. */
  active: z.boolean(),
  /** Also of archived services. */
  serviceIds: z.array(z.uuid()),
  /** Whether they have any weekly hours. */
  hasHours: z.boolean(),
  /** Whether they ever had one, also cancelled. Then they cannot be deleted. */
  hasAppointments: z.boolean(),
});
export type StaffResponse = z.output<typeof staffResponseSchema>;

/** In the order of the calendar. */
export const staffListResponseSchema = z.object({ staff: z.array(staffResponseSchema) });
export type StaffListResponse = z.output<typeof staffListResponseSchema>;

/** The profile that belongs to the login, if there is one. */
export const ownStaffResponseSchema = z.object({ staff: staffResponseSchema.nullable() });
export type OwnStaffResponse = z.output<typeof ownStaffResponseSchema>;
