import 'server-only';
import {
  bookingChoicesResponseSchema,
  calendarResponseSchema,
  type CalendarResponse,
} from '@bookly/shared';
import { ApiError } from '@/lib/api/client';
import { api } from '@/lib/auth/session';
import { rangeOf, type CalendarPlace } from '@/lib/calendar/place';
import { toColumns, type CalendarDays } from './to-columns';

export interface LoadedCalendar extends CalendarDays {
  /** As in the address, but without someone who does not exist. */
  place: CalendarPlace;
  /** Who the week, or the day on a phone, is about. */
  personId: string | undefined;
  timezone: string;
  today: string;
  /** Who can be chosen. */
  staff: { id: string; name: string }[];
  /** When it was loaded, in milliseconds. */
  now: number;
}

/** What can be booked by hand, for the form. */
export const loadChoices = (businessId: string) =>
  api(`/businesses/${businessId}/appointments/choices`, { response: bookingChoicesResponseSchema });

export async function loadCalendar(
  businessId: string,
  place: CalendarPlace,
): Promise<LoadedCalendar> {
  const load = (staffId: string | null) => {
    const search = new URLSearchParams({ ...rangeOf(place), ...(staffId && { staffId }) });
    return api(`/businesses/${businessId}/calendar?${search.toString()}`, {
      response: calendarResponseSchema,
    });
  };
  const { calendar, staffId } = await choosePerson(load, place);
  return {
    ...toColumns(calendar, { ...place, staffId }),
    place: { ...place, staffId: place.staffId === staffId ? staffId : null },
    personId: staffId,
    ...{ timezone: calendar.timezone, today: calendar.today, now: Date.now() },
    staff: calendar.staff.map(({ id, name }) => ({ id, name })),
  };
}

/** The address can name nobody, or someone who is gone or of another business. */
async function choosePerson(
  load: (staffId: string | null) => Promise<CalendarResponse>,
  { view, staffId }: CalendarPlace,
): Promise<{ calendar: CalendarResponse; staffId: string | undefined }> {
  if (view === 'week' && staffId) {
    try {
      const calendar = await load(staffId);
      if (calendar.staff.some(({ id }) => id === staffId)) return { calendar, staffId };
    } catch (error) {
      const isRefused = error instanceof ApiError && !error.isUnexpected;
      if (!isRefused) throw error;
    }
  }
  const calendar = await load(null);
  const person = calendar.staff.find(({ id }) => id === staffId) ?? calendar.staff[0];
  // A week is only about one person, also its hours.
  if (view === 'week' && person) return { calendar: await load(person.id), staffId: person.id };
  return { calendar, staffId: person?.id };
}
