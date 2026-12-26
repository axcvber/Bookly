'use server';

import {
  dateSchema,
  idSchema,
  saveHoursSchema,
  saveOverrideSchema,
  saveTimeOffSchema,
  timeOffResponseSchema,
  type Shift,
  type WeeklyShift,
} from '@bookly/shared';
import { z } from 'zod';
import { toMinutes } from '@/components/schedule/day-hours';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';
import { changeSchedule } from './change-schedule';
import type { ScheduleResult } from './types';

// As in the settings, the ID of the business comes from the page, not the cookie.

const businessPath = (businessId: string) => `/businesses/${idSchema.parse(businessId)}` as const;
const staffPath = (businessId: string, staffId: string) =>
  `${businessPath(businessId)}/staff/${idSchema.parse(staffId)}` as const;

/** Time off of a person or, without one, a holiday of the business. */
const timeOffPath = (businessId: string, staffId: string | null) =>
  staffId
    ? (`${staffPath(businessId, staffId)}/time-off` as const)
    : (`${businessPath(businessId)}/holidays` as const);

// Those that can leave appointments outside take the key of the ones to accept.

export async function saveHours(
  businessId: string,
  staffId: string,
  hours: WeeklyShift[],
  acceptedKey?: string,
) {
  return changeSchedule(
    (query) =>
      api(`${staffPath(businessId, staffId)}/hours${query}`, {
        method: 'PUT',
        body: saveHoursSchema.parse({ hours }),
        response: z.undefined(),
      }),
    acceptedKey,
  );
}

export async function saveOverride(
  businessId: string,
  staffId: string,
  { date, shifts }: { date: string; shifts: Shift[] },
  acceptedKey?: string,
) {
  return changeSchedule(
    (query) =>
      api(`${staffPath(businessId, staffId)}/overrides/${dateSchema.parse(date)}${query}`, {
        method: 'PUT',
        body: saveOverrideSchema.parse({ shifts }),
        response: z.undefined(),
      }),
    acceptedKey,
  );
}

export async function removeOverride(
  businessId: string,
  staffId: string,
  date: string,
  acceptedKey?: string,
) {
  return changeSchedule(
    (query) =>
      api(`${staffPath(businessId, staffId)}/overrides/${dateSchema.parse(date)}${query}`, {
        method: 'DELETE',
        response: z.undefined(),
      }),
    acceptedKey,
  );
}

export async function saveTimeOff(
  _state: FormState,
  form: FormData,
): Promise<FormState & ScheduleResult> {
  const startsOn = text(form, 'startsOn');
  const isPartOfDay = text(form, 'length') === 'hours';
  const [startMin, endMin] = isPartOfDay
    ? [toMinutes(text(form, 'startMin'), 'start'), toMinutes(text(form, 'endMin'), 'end')]
    : [null, null];
  if (isPartOfDay && (startMin === null || endMin === null)) {
    return { fields: { endMin: 'Enter a start and an end time.' } };
  }
  const input = saveTimeOffSchema.safeParse({
    ...{ startsOn, startMin, endMin, reason: text(form, 'reason') },
    endsOn: isPartOfDay ? startsOn : text(form, 'endsOn'),
  });
  if (!input.success) {
    return {
      fields: fieldErrors(input.error, {
        startsOn: 'Choose a day.',
        endsOn: 'Choose the first day or a later one.',
        endMin: 'Choose an end time after the start.',
        reason: 'Use up to 200 characters.',
      }),
    };
  }
  const path = timeOffPath(text(form, 'businessId'), text(form, 'staffId') || null);
  const id = text(form, 'timeOffId');
  const result = await changeSchedule(
    (query) =>
      api(id ? `${path}/${idSchema.parse(id)}${query}` : `${path}${query}`, {
        method: id ? 'PATCH' : 'POST',
        body: input.data,
        // Holidays have no status.
        response: timeOffResponseSchema.partial({ status: true }),
      }),
    text(form, 'acceptedKey') || undefined,
  );
  return { ...result, isSaved: !result.error && !result.overlaps };
}

export async function removeTimeOff(businessId: string, staffId: string | null, id: string) {
  return runChange(() =>
    api(`${timeOffPath(businessId, staffId)}/${idSchema.parse(id)}`, {
      method: 'DELETE',
      response: z.undefined(),
    }),
  );
}

export async function approveTimeOff(businessId: string, id: string, acceptedKey?: string) {
  return changeSchedule(
    (query) =>
      api(`${businessPath(businessId)}/time-off/${idSchema.parse(id)}/approve${query}`, {
        method: 'POST',
        response: z.undefined(),
      }),
    acceptedKey,
  );
}

export async function declineTimeOff(businessId: string, id: string): Promise<ScheduleResult> {
  const error = await runChange(() =>
    api(`${businessPath(businessId)}/time-off/${idSchema.parse(id)}/decline`, {
      method: 'POST',
      response: z.undefined(),
    }),
  );
  return error ? { error } : {};
}
