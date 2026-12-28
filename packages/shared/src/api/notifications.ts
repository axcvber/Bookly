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
]);
export type NotificationType = z.output<typeof notificationTypeSchema>;

/** Emails that could not be sent, about appointments that are still to come. */
export const failedNotificationsResponseSchema = z.object({
  notifications: z.array(
    z.object({
      id: z.uuid(),
      type: notificationTypeSchema,
      /** Who did not get it. The email is only there for people of the team. */
      recipient: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('customer'), name: z.string(), phone: z.string().nullable() }),
        z.object({ kind: z.literal('team'), email: z.string() }),
      ]),
      service: z.string(),
      staff: z.string(),
      startsAt: z.string(),
      /** Whether the address was refused. Otherwise sending did not work. */
      isAddressRefused: z.boolean(),
    }),
  ),
});
export type FailedNotificationsResponse = z.output<typeof failedNotificationsResponseSchema>;
