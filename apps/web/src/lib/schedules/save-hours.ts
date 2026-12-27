'use server';

import { idSchema, saveHoursSchema, type WeeklyShift } from '@bookly/shared';
import { z } from 'zod';
import { api } from '@/lib/auth/session';
import { changeSchedule, type ScheduleResult } from '@/lib/schedules/change-schedule';

/** Can leave appointments outside: takes the key of the ones to accept. */
export async function saveHours(
  businessId: string,
  staffId: string,
  hours: WeeklyShift[],
  acceptedKey?: string,
): Promise<ScheduleResult> {
  const person = `${idSchema.parse(businessId)}/staff/${idSchema.parse(staffId)}`;
  return changeSchedule(
    (query) =>
      api(`/businesses/${person}/hours${query}`, {
        method: 'PUT',
        body: saveHoursSchema.parse({ hours }),
        response: z.undefined(),
      }),
    acceptedKey,
  );
}
