import 'server-only';
import { failedNotificationsResponseSchema } from '@bookly/shared';
import { api } from '@/lib/auth/session';

/** Emails about appointments to come that could not be sent. For owners and admins. */
export const loadFailedEmails = async (businessId: string) =>
  (
    await api(`/businesses/${businessId}/notifications/failed`, {
      response: failedNotificationsResponseSchema,
    })
  ).notifications;
