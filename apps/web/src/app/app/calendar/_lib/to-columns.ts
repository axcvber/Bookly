import {
  addDays,
  dateIn,
  END_OF_DAY,
  minuteIn,
  type CalendarResponse,
  type CalendarStatus,
} from '@bookly/shared';
import type { AppointmentInfo } from '@/components/calendar/appointment-details';
import type {
  CalendarAppointment,
  CalendarColumn,
  CalendarTimeOff,
} from '@/components/calendar/calendar-grid';
import { staffColor } from '@/components/calendar/staff-colors';
import { formatDay, formatDuration, formatPrice, formatRange, formatTime } from '@/lib/format';
import { rangeOf, type CalendarView } from '@/lib/calendar/place';

const LOCALE = 'en-GB';
const MINUTE = 60_000;

type Appointment = CalendarResponse['appointments'][number];
type TimeOff = CalendarResponse['timeOff'][number];

export interface CalendarDays {
  columns: CalendarColumn[];
  dayStart: number;
  dayEnd: number;
  /** When the first appointment starts, on any of the days. */
  firstStart: number | undefined;
  /** By appointment. */
  details: Record<string, AppointmentInfo>;
  /** When holds run out, in milliseconds, by appointment. */
  holds: Record<string, number>;
}

interface Options {
  view: CalendarView;
  date: string;
  /** Who the week is about. */
  staffId: string | undefined;
}

/** What the grid draws: a column for each person, or for each day of one person. */
export function toColumns(calendar: CalendarResponse, options: Options): CalendarDays {
  const { timezone, today, staff } = calendar;
  const { view, date, staffId } = options;
  const people = staff.map((person, index) => ({ ...person, color: staffColor(index) }));
  const { from } = rangeOf(options);
  const shown =
    view === 'day'
      ? people.map((person) => ({ person, date }))
      : people
          .filter(({ id }) => id === staffId)
          .flatMap((person) =>
            [0, 1, 2, 3, 4, 5, 6].map((offset) => ({ person, date: addDays(from, offset) })),
          );
  const placed = shown.map((column) => ({
    ...column,
    appointments: calendar.appointments
      .filter((appointment) => appointment.staffId === column.person.id)
      .flatMap((appointment) => placeOn(column.date, appointment, timezone) ?? []),
  }));

  const all = placed.flatMap(({ appointments }) => appointments);
  const spans = all.map(({ start, end, bufferBeforeMinutes = 0, bufferMinutes = 0 }) => ({
    start: start - bufferBeforeMinutes,
    end: end + bufferMinutes,
  }));
  const { startMin, endMin } = calendar.hours ?? { startMin: 9 * 60, endMin: 17 * 60 };
  const dayStart = Math.floor(Math.min(startMin, ...spans.map(({ start }) => start)) / 60) * 60;
  const dayEnd = Math.ceil(Math.max(endMin, ...spans.map(({ end }) => end)) / 60) * 60;

  const names = new Map(staff.map(({ id, name }) => [id, name]));
  return {
    columns: placed.map(({ person, date: day, appointments }) => ({
      id: view === 'day' ? person.id : day,
      name: view === 'day' ? person.name : dayName(day),
      ...(view === 'day' && { person: { photo: person.photoUrl ?? undefined } }),
      ...{ color: person.color, isToday: day === today, appointments },
      timeOff: timeOffOn(
        day,
        calendar.timeOff.filter((item) => item.staffId === null || item.staffId === person.id),
        { dayStart, dayEnd },
      ),
    })),
    ...{ dayStart, dayEnd },
    firstStart: all.length > 0 ? Math.min(...all.map(({ start }) => start)) : undefined,
    details: Object.fromEntries(
      calendar.appointments.map((appointment) => [
        appointment.id,
        toDetails(appointment, names.get(appointment.staffId) ?? '', { timezone, today }),
      ]),
    ),
    holds: Object.fromEntries(
      calendar.appointments.flatMap(({ id, holdExpiresAt }) =>
        holdExpiresAt ? [[id, Date.parse(holdExpiresAt)]] : [],
      ),
    ),
  };
}

const minutesBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / MINUTE;

/** The part of an appointment that is on this date, if there is one. */
function placeOn(
  date: string,
  { id, status, startsAt, endsAt, blockedFrom, blockedTo, service, customer }: Appointment,
  timezone: string,
): CalendarAppointment | null {
  const [starts, ends] = [new Date(startsAt), new Date(endsAt)];
  const firstDate = dateIn(timezone, starts);
  // What ends at midnight is not on the next day.
  const lastDate = dateIn(timezone, new Date(ends.getTime() - 1));
  if (date < firstDate || date > lastDate) return null;

  const start = date === firstDate ? minuteIn(timezone, starts) : 0;
  const clockEnd = date === lastDate ? minuteIn(timezone, ends) || END_OF_DAY : END_OF_DAY;
  // When the clocks go back in between, the end looks too early or even before the start.
  const isWhole = firstDate === lastDate;
  const realEnd = isWhole ? start + minutesBetween(startsAt, endsAt) : clockEnd;
  const end = Math.min(END_OF_DAY, Math.max(clockEnd, realEnd));
  const before = Math.min(start, minutesBetween(blockedFrom, startsAt));
  const after = Math.min(END_OF_DAY - end, minutesBetween(endsAt, blockedTo));
  return {
    ...{ id, start, end, status, service, customer: customer.name },
    time: timesOf({ startsAt, endsAt }, timezone),
    ...(date === firstDate && before > 0 && { bufferBeforeMinutes: before }),
    ...(date === lastDate && after > 0 && { bufferMinutes: after }),
  };
}

const timesOf = ({ startsAt, endsAt }: Pick<Appointment, 'startsAt' | 'endsAt'>, zone: string) =>
  [startsAt, endsAt].map((moment) => formatTime(new Date(moment), zone, LOCALE)).join('–');

/** Cut to the hours that are shown. A whole day hides the rest. */
function timeOffOn(
  date: string,
  items: TimeOff[],
  { dayStart, dayEnd }: { dayStart: number; dayEnd: number },
): CalendarTimeOff[] {
  const ofDay = items
    .filter(({ startsOn, endsOn }) => startsOn <= date && date <= endsOn)
    // Holidays first: they say more than the time off of one person.
    .toSorted((a, b) => Number(a.staffId !== null) - Number(b.staffId !== null));
  const titleOf = ({ staffId }: TimeOff) => (staffId === null ? 'Holiday' : 'Time off');
  const whole = ofDay.find(({ startMin }) => startMin === null);
  if (whole) return [{ start: dayStart, end: dayEnd, title: titleOf(whole), time: 'All day' }];
  return ofDay
    .map((item) => ({ item, from: item.startMin ?? 0, to: item.endMin ?? END_OF_DAY }))
    .map(({ item, from, to }) => ({
      ...{ start: Math.max(from, dayStart), end: Math.min(to, dayEnd) },
      ...{ title: titleOf(item), time: formatRange(from, to, LOCALE) },
    }))
    .filter(({ start, end }) => start < end);
}

const dayName = (date: string) =>
  new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(date))
    .replace(',', '');

function toDetails(
  appointment: Appointment,
  staff: string,
  { timezone, today }: { timezone: string; today: string },
): AppointmentInfo {
  const { id, startsAt, endsAt, blockedFrom, blockedTo, service, customer } = appointment;
  const status: CalendarStatus = appointment.status;
  const buffer = (minutes: number) => minutes > 0 && `${formatDuration(minutes)} buffer`;
  const length = [
    buffer(minutesBetween(blockedFrom, startsAt)),
    formatDuration(minutesBetween(startsAt, endsAt)),
    buffer(minutesBetween(endsAt, blockedTo)),
  ];
  return {
    ...{ id, status, service, staff, startsAt, time: timesOf(appointment, timezone) },
    ...{ staffId: appointment.staffId, serviceId: appointment.serviceId },
    day: formatDay(dateIn(timezone, new Date(startsAt)), today, LOCALE),
    length: length.filter(Boolean).join(' + '),
    ...{ customer: customer.name, phone: customer.phone, email: customer.email ?? null },
    ...{ hasEmail: customer.hasEmail, customerId: customer.id ?? null },
    price: formatPrice(appointment.priceMinor, appointment.currency, LOCALE),
    paid: appointment.paidMinor
      ? formatPrice(appointment.paidMinor, appointment.currency, LOCALE)
      : null,
  };
}
