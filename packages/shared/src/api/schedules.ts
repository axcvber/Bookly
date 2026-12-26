import { z } from 'zod';
import { optional } from './businesses.js';

/** Minutes after midnight at the end of the day. */
export const END_OF_DAY = 24 * 60;

const shiftFields = {
  /** Minutes after midnight on the clock of the business. */
  startMin: z
    .int()
    .min(0)
    .max(END_OF_DAY - 1),
  /** 1440 is midnight at the end of the day. */
  endMin: z.int().min(1).max(END_OF_DAY),
};

/** A time without a break. */
export interface Shift {
  startMin: number;
  endMin: number;
}

const endsAfterStart = ({ startMin, endMin }: Shift) => startMin < endMin;
const ENDS_BEFORE_START = 'has to end after it starts';

/** Whether there is a break between all of them, in any order. */
export function areApart(shifts: Shift[]): boolean {
  const sorted = shifts.toSorted((a, b) => a.startMin - b.startMin);
  return sorted.every((shift, index) => {
    const before = sorted[index - 1];
    return !before || before.endMin < shift.startMin;
  });
}

/** 1 is Monday, 7 is Sunday. */
export const weekdays = [1, 2, 3, 4, 5, 6, 7] as const;

const weeklyShiftSchema = z.object({ weekday: z.int().min(1).max(7), ...shiftFields });
export type WeeklyShift = z.output<typeof weeklyShiftSchema>;

/** A whole week. A day without any is free. Breaks are the gaps in between. */
export const saveHoursSchema = z.object({
  hours: z
    .array(weeklyShiftSchema.refine(endsAfterStart, ENDS_BEFORE_START))
    .max(70)
    .refine(
      (hours) => weekdays.every((day) => areApart(hours.filter(({ weekday }) => weekday === day))),
      'must have a break between two times of one day',
    ),
});
export type SaveHoursInput = z.output<typeof saveHoursSchema>;

/** A day of the calendar, such as 2026-12-28. The limits catch typing mistakes. */
export const dateSchema = z.iso
  .date()
  .refine((date) => date >= '2000-01-01' && date < '2100-01-01', 'has to be from 2000 to 2099');

const shiftSchema = z.object(shiftFields);

/** What replaces the weekly hours on one date. Without shifts it is a free day. */
export const saveOverrideSchema = z.object({
  shifts: z
    .array(shiftSchema.refine(endsAfterStart, ENDS_BEFORE_START))
    .max(10)
    .refine(areApart, 'must have a break between two of them'),
});
export type SaveOverrideInput = z.output<typeof saveOverrideSchema>;

/** For one person or, as a holiday, for the whole business. */
export const saveTimeOffSchema = z
  .object({
    startsOn: dateSchema,
    /** The last day, not the day after. */
    endsOn: dateSchema,
    /** Both null for whole days. */
    startMin: shiftFields.startMin.nullable(),
    endMin: shiftFields.endMin.nullable(),
    /** Never shown to customers. */
    reason: optional(z.string().trim().max(200)),
  })
  .refine(({ startsOn, endsOn }) => startsOn <= endsOn, {
    path: ['endsOn'],
    message: 'has to be the first day or later',
  })
  .refine(({ startMin, endMin }) => (startMin === null) === (endMin === null), {
    path: ['endMin'],
    message: 'needs both a start and an end',
  })
  .refine(({ startMin, endMin }) => startMin === null || endMin === null || startMin < endMin, {
    path: ['endMin'],
    message: ENDS_BEFORE_START,
  })
  .refine(({ startsOn, endsOn, startMin }) => startMin === null || startsOn === endsOn, {
    path: ['startMin'],
    message: 'is only possible for a single day',
  });
export type SaveTimeOffInput = z.output<typeof saveTimeOffSchema>;

/** For everything that changes when people work. */
export const scheduleChangeQuerySchema = z.object({
  /** The key of the appointments that may stay outside, from the refused request. */
  overlaps: z.string().max(100).optional(),
});
export type ScheduleChangeQuery = z.output<typeof scheduleChangeQuerySchema>;

const timeOffFields = {
  id: z.uuid(),
  startsOn: z.string(),
  endsOn: z.string(),
  startMin: z.int().nullable(),
  endMin: z.int().nullable(),
  reason: z.string().nullable(),
};

export const timeOffStatusSchema = z.enum(['pending', 'approved', 'declined']);
export type TimeOffStatus = z.output<typeof timeOffStatusSchema>;

export const timeOffResponseSchema = z.object({ ...timeOffFields, status: timeOffStatusSchema });
export type TimeOffResponse = z.output<typeof timeOffResponseSchema>;

export const holidayResponseSchema = z.object(timeOffFields);
export type HolidayResponse = z.output<typeof holidayResponseSchema>;

export const holidayListResponseSchema = z.object({ holidays: z.array(holidayResponseSchema) });
export type HolidayListResponse = z.output<typeof holidayListResponseSchema>;

/** Waiting for a decision, the earliest first. */
export const timeOffRequestListResponseSchema = z.object({
  requests: z.array(z.object({ ...timeOffFields, staffId: z.uuid(), staffName: z.string() })),
});
export type TimeOffRequestListResponse = z.output<typeof timeOffRequestListResponseSchema>;

export const overrideResponseSchema = z.object({
  date: z.string(),
  /** Empty means not working. */
  shifts: z.array(shiftSchema),
});
export type OverrideResponse = z.output<typeof overrideResponseSchema>;

/** Dates that are over are left out. */
export const scheduleResponseSchema = z.object({
  hours: z.array(weeklyShiftSchema),
  overrides: z.array(overrideResponseSchema),
  timeOff: z.array(timeOffResponseSchema),
  /** Of the whole business. */
  holidays: z.array(holidayResponseSchema),
});
export type ScheduleResponse = z.output<typeof scheduleResponseSchema>;
