import { addDays, areApart, countDays, dateIn, slotIntervals, weekdayOf } from '@bookly/shared';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { findOutside } from './outside.js';
import { findSlots, type SlotQuery } from './slots.js';

const MINUTE = 60_000;

/** Dates on which the clocks change, and a zone where they never do. */
const places = [
  { timeZone: 'Europe/Copenhagen', dates: ['2027-03-28', '2027-10-31'] },
  { timeZone: 'America/Santiago', dates: ['2027-04-03', '2027-09-05'] },
  { timeZone: 'America/Havana', dates: ['2027-03-14', '2027-11-07'] },
  { timeZone: 'Australia/Lord_Howe', dates: ['2027-04-04', '2027-10-03'] },
  { timeZone: 'Asia/Kolkata', dates: ['2027-01-01', '2027-06-30'] },
];

// ---- A slow and simple version of the engine that shares no code with it ----

/** What the clock shows at a moment, as text that sorts by time. */
interface Tick {
  moment: number;
  local: string;
}

const clocks = new Map<string, Tick[]>();

/** Every minute of the week around a date. */
function ticksAround(timeZone: string, date: string): Tick[] {
  const key = `${timeZone} ${date}`;
  let ticks = clocks.get(key);
  if (!ticks) {
    const format = new Intl.DateTimeFormat('sv-SE', {
      ...{ timeZone, dateStyle: 'short', timeStyle: 'short' },
    });
    const start = Date.parse(date) - 4 * 1440 * MINUTE;
    ticks = Array.from({ length: 9 * 1440 }, (_, index) => {
      const moment = start + index * MINUTE;
      return { moment, local: format.format(moment) };
    });
    clocks.set(key, ticks);
  }
  return ticks;
}

/** As the clock shows it, such as 2027-03-28 09:00. */
function show(date: string, minute: number): string {
  if (minute === 1440) return show(addDays(date, 1), 0);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date} ${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

function slowSlots(query: SlotQuery, ticks: Tick[]): number[] {
  const { timeZone, service, policies, now } = query;
  /** The minute in which the clock first reaches a time, or passes it. */
  const reach = (date: string, minute: number) => {
    const wanted = show(date, minute);
    const index = ticks.findIndex(({ local }) => local >= wanted);
    return index === -1 ? ticks.length : index;
  };

  const free = new Array<boolean>(ticks.length).fill(false);
  for (const date of new Set(ticks.map(({ local }) => local.slice(0, 10)))) {
    const override = query.overrides.find((item) => item.date === date);
    const shifts = override?.shifts ?? query.hours.filter((s) => s.weekday === weekdayOf(date));
    for (const { startMin, endMin } of shifts) {
      free.fill(true, reach(date, startMin), reach(date, endMin));
    }
  }
  for (const { startsOn, endsOn, startMin, endMin } of query.timeOff) {
    free.fill(false, reach(startsOn, startMin ?? 0), reach(endsOn, endMin ?? 1440));
  }
  for (const { from, to } of query.busy) {
    ticks.forEach(({ moment }, index) => {
      if (moment < to.getTime() && moment + MINUTE > from.getTime()) free[index] = false;
    });
  }

  const today = dateIn(timeZone, now);
  const seen = new Set<string>();
  return ticks.flatMap(({ moment, local }, index) => {
    const isFirst = !seen.has(local);
    seen.add(local);
    const date = local.slice(0, 10);
    const daysAhead = countDays(today, date) - 1;
    const needed = free.slice(
      Math.max(0, index - service.bufferBeforeMin),
      index + service.durationMin + service.bufferAfterMin,
    );
    const fits =
      isFirst &&
      date >= query.from &&
      date <= query.to &&
      daysAhead >= 0 &&
      daysAhead <= policies.maxDaysAhead &&
      Number(local.slice(-2)) % policies.slotIntervalMin === 0 &&
      moment >= now.getTime() + policies.minNoticeMin * MINUTE &&
      needed.every(Boolean);
    return fits ? [moment] : [];
  });
}

// ---- Random schedules ----

/** Often on a full or half hour, so that ranges touch and hit the changed hours. */
const minuteOfDay = fc.oneof(
  fc.integer({ min: 0, max: 48 }).map((half) => half * 30),
  fc.integer({ min: 0, max: 6 }).map((half) => half * 30),
  fc.integer({ min: 0, max: 1440 }),
);

const shift = fc
  .tuple(minuteOfDay, minuteOfDay)
  .filter(([a, b]) => a !== b)
  .map(([a, b]) => ({ startMin: Math.min(a, b), endMin: Math.max(a, b) }));
const shifts = fc.array(shift, { maxLength: 3 }).filter(areApart);

const queries = fc.constantFrom(...places).chain(({ timeZone, dates }) =>
  fc.constantFrom(...dates).chain((middle) => {
    const date = fc.integer({ min: -2, max: 2 }).map((days) => addDays(middle, days));
    const moment = fc
      .integer({ min: -2 * 1440, max: 3 * 1440 })
      .map((minutes) => Date.parse(middle) + minutes * MINUTE);
    const timeOff = fc.oneof(
      fc.tuple(date, date).map((days) => {
        const [startsOn = '', endsOn = ''] = days.toSorted();
        return { startsOn, endsOn, startMin: null, endMin: null };
      }),
      fc.tuple(date, shift).map(([day, times]) => ({ startsOn: day, endsOn: day, ...times })),
    );
    const busy = fc
      .tuple(moment, fc.integer({ min: 1, max: 300 }))
      .map(([from, minutes]) => ({ from: new Date(from), to: new Date(from + minutes * MINUTE) }));

    const query: fc.Arbitrary<SlotQuery> = fc.record({
      timeZone: fc.constant(timeZone),
      from: fc.integer({ min: -1, max: 0 }).map((days) => addDays(middle, days)),
      to: fc.integer({ min: 0, max: 1 }).map((days) => addDays(middle, days)),
      hours: fc
        .array(shifts, { minLength: 7, maxLength: 7 })
        .map((week) =>
          week.flatMap((times, index) => times.map((time) => ({ weekday: index + 1, ...time }))),
        ),
      overrides: fc.uniqueArray(fc.record({ date, shifts }), {
        ...{ maxLength: 2, selector: (override) => override.date },
      }),
      timeOff: fc.array(timeOff, { maxLength: 1 }),
      busy: fc.array(busy, { maxLength: 5 }),
      service: fc.record({
        durationMin: fc.integer({ min: 5, max: 240 }),
        bufferBeforeMin: fc.constantFrom(0, 0, 10, 45),
        bufferAfterMin: fc.constantFrom(0, 0, 10, 45),
      }),
      policies: fc.record({
        slotIntervalMin: fc.constantFrom(...slotIntervals),
        minNoticeMin: fc.constantFrom(0, 60, 1440),
        maxDaysAhead: fc.integer({ min: 0, max: 10 }),
      }),
      now: fc
        .integer({ min: -8 * 1440 * MINUTE, max: 1440 * MINUTE })
        .map((ms) => new Date(Date.parse(middle) + ms)),
    });
    return query.map((value) => ({ query: value, middle }));
  }),
);

const startsOf = (query: SlotQuery) => findSlots(query).map(({ startsAt }) => startsAt.getTime());

it('never returns a slot that overlaps a busy range, buffers included', async () => {
  await fc.assert(
    fc.property(queries, ({ query }) => {
      const { bufferBeforeMin, bufferAfterMin } = query.service;
      for (const { startsAt, endsAt } of findSlots(query)) {
        const from = startsAt.getTime() - bufferBeforeMin * MINUTE;
        const to = endsAt.getTime() + bufferAfterMin * MINUTE;
        for (const busy of query.busy) {
          expect(from >= busy.to.getTime() || to <= busy.from.getTime()).toBe(true);
        }
      }
    }),
    { numRuns: 1000 },
  );
}, 60_000);

it('returns no other slots when one more range is busy', async () => {
  await fc.assert(
    fc.property(queries, ({ query }) => {
      const before = new Set(startsOf({ ...query, busy: query.busy.slice(1) }));
      expect(startsOf(query).every((start) => before.has(start))).toBe(true);
    }),
    { numRuns: 1000 },
  );
}, 60_000);

it('finds exactly the slots that a check of every minute finds, in order', async () => {
  let found = 0;
  await fc.assert(
    fc.property(queries, ({ query, middle }) => {
      const starts = startsOf(query);
      found += starts.length;
      expect(starts).toEqual(slowSlots(query, ticksAround(query.timeZone, middle)));
    }),
    { numRuns: Number(process.env.PROPERTY_RUNS ?? 300) },
  );
  // Otherwise the random schedules would prove nothing.
  expect(found).toBeGreaterThan(300);
}, 600_000);

it('finds outside of the working time exactly what is not offered as a slot', async () => {
  let [inside, outside] = [0, 0];
  await fc.assert(
    fc.property(queries, ({ query }) => {
      const free = { ...query, busy: [] };
      const allDay = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        ...{ weekday, startMin: 0, endMin: 1440 },
      }));
      const { bufferBeforeMin, bufferAfterMin } = query.service;
      const appointments = findSlots({ ...free, hours: allDay, overrides: [], timeOff: [] }).map(
        ({ startsAt, endsAt }) => ({
          startsAt,
          blockedFrom: new Date(startsAt.getTime() - bufferBeforeMin * MINUTE),
          blockedTo: new Date(endsAt.getTime() + bufferAfterMin * MINUTE),
        }),
      );
      const found = new Set(findOutside({ ...free, appointments }));
      const rest = appointments.filter((appointment) => !found.has(appointment));
      outside += found.size;
      inside += rest.length;
      expect(rest.map(({ startsAt }) => startsAt.getTime())).toEqual(startsOf(free));
    }),
    { numRuns: 300 },
  );
  // Otherwise the random schedules would prove nothing.
  expect(Math.min(inside, outside)).toBeGreaterThan(300);
}, 60_000);
