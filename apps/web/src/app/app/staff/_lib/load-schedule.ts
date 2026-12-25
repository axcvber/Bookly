import 'server-only';
import {
  countDays,
  dateIn,
  holidayListResponseSchema,
  scheduleResponseSchema,
  timeOffRequestListResponseSchema,
  type BusinessResponse,
  type HolidayResponse,
  type OverrideResponse,
  type TimeOffResponse,
} from '@bookly/shared';
import { api } from '@/lib/auth/session';
import { formatDay, formatDays, formatRange } from '@/lib/format';
import type { OverrideItem, Schedule, TimeOffItem, TimeOffRequest } from './types';

const LOCALE = 'en-GB';

type Business = Pick<BusinessResponse, 'id' | 'timezone'>;

const todayIn = ({ timezone }: Business) => dateIn(timezone, new Date());

// Dates are written here and not in the browser, which may write them differently.

const describeOverride = ({ date, shifts }: OverrideResponse, today: string): OverrideItem => ({
  ...{ date, shifts, days: formatDay(date, today, LOCALE) },
  times: shifts.map(({ startMin, endMin }) => formatRange(startMin, endMin, LOCALE)).join(', '),
});

function describeTimeOff(
  { status = 'approved', ...item }: HolidayResponse & Partial<Pick<TimeOffResponse, 'status'>>,
  today: string,
): TimeOffItem {
  const { startsOn, endsOn, startMin, endMin } = item;
  const count = countDays(startsOn, endsOn);
  return {
    ...item,
    status,
    days: formatDays(startsOn, endsOn, today, LOCALE),
    length:
      startMin !== null && endMin !== null
        ? formatRange(startMin, endMin, LOCALE)
        : `${count} ${count === 1 ? 'day' : 'days'}`,
  };
}

export async function loadSchedule(business: Business, staffId: string): Promise<Schedule> {
  const today = todayIn(business);
  const { hours, overrides, timeOff, holidays } = await api(
    `/businesses/${business.id}/staff/${staffId}/schedule`,
    { response: scheduleResponseSchema },
  );
  return {
    ...{ today, hours },
    overrides: overrides.map((item) => describeOverride(item, today)),
    timeOff: timeOff.map((item) => describeTimeOff(item, today)),
    holidays: holidays.map((item) => describeTimeOff(item, today)),
  };
}

export async function loadHolidays(
  business: Business,
): Promise<{ today: string; holidays: TimeOffItem[] }> {
  const today = todayIn(business);
  const { holidays } = await api(`/businesses/${business.id}/holidays`, {
    response: holidayListResponseSchema,
  });
  return { today, holidays: holidays.map((item) => describeTimeOff(item, today)) };
}

export async function loadRequests(business: Business): Promise<TimeOffRequest[]> {
  const today = todayIn(business);
  const { requests } = await api(`/businesses/${business.id}/time-off/requests`, {
    response: timeOffRequestListResponseSchema,
  });
  return requests.map(({ staffId, staffName, ...item }) => ({
    ...{ staffId, staffName, ...describeTimeOff({ ...item, status: 'pending' }, today) },
  }));
}
