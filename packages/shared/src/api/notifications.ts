import { z } from 'zod';

export const MAX_REMINDERS = 3;

/** How long before the start customers get a reminder. */
export const remindersSchema = z.object({
  offsetsMin: z
    .array(
      z
        .int()
        .min(60)
        .max(7 * 24 * 60),
    )
    .max(MAX_REMINDERS)
    .refine((offsets) => new Set(offsets).size === offsets.length, 'has the same time twice'),
});
export type Reminders = z.output<typeof remindersSchema>;

export const notificationTypeSchema = z.enum([
  'confirmation',
  'reminder',
  'rescheduled',
  'cancelled',
  'invitation',
  'time_off_requested',
  'time_off_approved',
  'time_off_declined',
]);
export type NotificationType = z.output<typeof notificationTypeSchema>;

/** Emails that could not be sent, about what is not over yet. */
export const failedNotificationsResponseSchema = z.object({
  notifications: z.array(
    z.object({
      id: z.uuid(),
      type: notificationTypeSchema,
      /** Who did not get it. The email is only there for the team and who is invited. */
      recipient: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('customer'), name: z.string(), phone: z.string().nullable() }),
        z.object({ kind: z.literal('team'), email: z.string() }),
      ]),
      about: z.discriminatedUnion('kind', [
        z.object({
          kind: z.literal('appointment'),
          service: z.string(),
          staff: z.string(),
          startsAt: z.string(),
        }),
        z.object({ kind: z.literal('invitation') }),
        z.object({
          kind: z.literal('time_off'),
          staff: z.string(),
          startsOn: z.string(),
          endsOn: z.string(),
        }),
      ]),
      /** Whether the address was refused. Otherwise sending did not work. */
      isAddressRefused: z.boolean(),
    }),
  ),
});
export type FailedNotificationsResponse = z.output<typeof failedNotificationsResponseSchema>;
