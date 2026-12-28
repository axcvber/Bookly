import { addDays, dateSchema } from '@bookly/shared';
import { z } from 'zod';
import { mondayOf } from '@/lib/booking/times';

export type CalendarView = 'day' | 'week';

/** Where in the calendar someone is. It is in the address, so links and Back work. */
export interface CalendarPlace {
  view: CalendarView;
  /** Such as 2026-12-28. In a week, any of its days. */
  date: string;
  /** Who the week, or the day on a phone, is about. Null for the first one. */
  staffId: string | null;
}

type SearchParams = Record<string, string | string[] | undefined>;

/** Whatever is not valid becomes today, by day. */
export function readPlace(params: SearchParams, today: string): CalendarPlace {
  const date = dateSchema.safeParse(params['date']).data;
  // The week around it has to be valid, too.
  const isUsable =
    date && [-7, 7].every((days) => dateSchema.safeParse(addDays(date, days)).success);
  return {
    view: params['view'] === 'week' ? 'week' : 'day',
    date: isUsable ? date : today,
    staffId: z.uuid().safeParse(params['staff']).data ?? null,
  };
}

/** Today is left out, so that the link still means today tomorrow. */
export function pathOf({ view, date, staffId }: CalendarPlace, today: string): string {
  const search = new URLSearchParams({
    ...(view === 'week' && { view }),
    ...(date !== today && { date }),
    ...(staffId && { staff: staffId }),
  }).toString();
  return `/app/calendar${search && `?${search}`}`;
}

/** The first and the last date that are shown. */
export function rangeOf({ view, date }: Pick<CalendarPlace, 'view' | 'date'>) {
  const from = view === 'week' ? mondayOf(date) : date;
  return { from, to: view === 'week' ? addDays(from, 6) : from };
}
