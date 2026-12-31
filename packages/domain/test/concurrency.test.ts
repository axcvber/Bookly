import type { AppointmentStatus, Database } from '@bookly/db';
import { createDatabase } from '@bookly/db';
import { testEnv } from '@bookly/db/testing';
import type { BookingInput } from '@bookly/shared';
import { afterAll, describe, expect, it } from 'vitest';
import {
  canChange,
  cancelAppointment,
  confirmAppointment,
  createAppointment,
  rescheduleAppointment,
  setPolicies,
  setStaffActive,
  setStaffBookable,
  OverlapsError,
  setWeeklyHours,
  settleAppointment,
} from '../src/index.js';
import { at, cleanUp, DAY, db, minutesLater, newSalon, now, type BookingOptions } from './salon.js';

// Two pools, like two containers of the API: nothing may work only because the
// requests share the memory of one process.
const servers = [1, 2].map(() => createDatabase({ url: testEnv('DATABASE_URL') }));
const serverOf = (index: number): Database => servers[index % servers.length] ?? db;

afterAll(async () => {
  await Promise.all(servers.map((server) => server.disconnect()));
  await cleanUp();
});

type Salon = Awaited<ReturnType<typeof newSalon>>;

const iso = (time: string, date = DAY) => at(time, date).toISOString();
/** The day this many days after DAY. */
const day = (offset: number) =>
  minutesLater(at('00:00'), offset * 1440)
    .toISOString()
    .slice(0, 10);

/** Starts all of them before any has finished. */
const many = <T>(count: number, run: (index: number) => Promise<T>) =>
  Promise.allSettled(Array.from({ length: count }, (_, index) => run(index)));

const codeOf = (reason: unknown) => (reason as { code?: string }).code ?? String(reason);

/** How often each came out: the status, or the code of the error. */
function count(results: PromiseSettledResult<{ status: string } | void>[]) {
  const counts: Record<string, number> = {};
  for (const result of results) {
    const name =
      result.status === 'rejected' ? codeOf(result.reason) : (result.value?.status ?? 'done');
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts;
}

const bookOn = async (
  salon: Salon,
  index: number,
  changes: Partial<BookingInput>,
  options: BookingOptions = {},
) => {
  const { context, input } = await salon.prepare(changes, options);
  return createAppointment(serverOf(index), context, input);
};

const by = (salon: Salon, when = now) => ({
  ...{ tenantId: salon.tenantId, actor: 'customer' as const, now: when },
});

/** Pairs of one person that overlap although both are active. Asks PostgreSQL itself. */
const overlaps = (salon: Salon) =>
  db.withTenant(
    salon.tenantId,
    (tx) => tx.$queryRaw<unknown[]>`
      select a.id, b.id as other from app.appointments a
      join app.appointments b on a.staff_id = b.staff_id and a.id < b.id
        and a.blocked_from < b.blocked_to and b.blocked_from < a.blocked_to
      where a.status in ('held', 'confirmed') and b.status in ('held', 'confirmed')`,
  );

describe('100 customers at the same moment', () => {
  it('get one appointment for one time', async () => {
    const salon = await newSalon();
    const results = await many(100, (index) => bookOn(salon, index, {}));
    expect(count(results)).toEqual({ confirmed: 1, SLOT_TAKEN: 99 });
    expect(await salon.all()).toHaveLength(1);
    // The others leave nothing behind.
    expect(await salon.customers()).toHaveLength(1);
  });

  it('get one hold for one time', async () => {
    const salon = await newSalon();
    await salon.paidService();
    const results = await many(100, (index) => bookOn(salon, index, {}, { status: 'held' }));
    expect(count(results)).toEqual({ held: 1, SLOT_TAKEN: 99 });
  });

  it('get everyone who is free, once each, with any available', async () => {
    const salon = await newSalon({ staff: 5 });
    const results = await many(100, (index) => bookOn(salon, index, { staffId: null }));
    expect(count(results)).toEqual({ confirmed: 5, SLOT_TAKEN: 95 });
    const staff = (await salon.all()).map(({ staffId }) => staffId);
    expect(staff.toSorted()).toEqual(salon.staffIds.toSorted());
  });

  it('are all served when there are as many people free, with any available', async () => {
    // Several times, because everyone has to choose at the same moment to get this wrong.
    for (let round = 0; round < 5; round++) {
      const salon = await newSalon({ staff: 5 });
      const results = await many(5, (index) => bookOn(salon, index, { staffId: null }));
      expect(count(results)).toEqual({ confirmed: 5 });
    }
  });

  it('never get times that overlap', async () => {
    const salon = await newSalon({ staff: 2, buffer: 15 });
    const times = ['09:00', '09:30', '10:00', '10:30'];
    const results = await many(100, (index) =>
      bookOn(salon, index, {
        startsAt: iso(times[index % 4] ?? ''),
        staffId: [null, ...salon.staffIds][index % 3] ?? null,
      }),
    );
    const { confirmed = 0, ...others } = count(results);
    expect(Object.keys(others)).toEqual(['SLOT_TAKEN']);
    expect(await salon.all()).toHaveLength(confirmed);
    expect(confirmed).toBeGreaterThanOrEqual(2);
    expect(await overlaps(salon)).toEqual([]);
  });
});

it('the same request 100 times is one appointment', async () => {
  const salon = await newSalon({ staff: 3 });
  const request = salon.request({ staffId: null });
  const results = await many(100, (index) =>
    createAppointment(serverOf(index), salon.context, request),
  );
  expect(count(results)).toEqual({ confirmed: 100 });
  const [only] = await salon.all();
  expect(await salon.all()).toHaveLength(1);
  for (const result of results) {
    expect(result.status === 'fulfilled' && result.value.id).toBe(only?.id);
  }
  expect(await salon.events(only?.id ?? '')).toHaveLength(1);
});

describe('moving', () => {
  it('gives one time to one of 100 appointments, and the others stay where they are', async () => {
    const salon = await newSalon();
    const times = ['09:00', '10:00', '11:00'];
    const booked = await many(100, (index) =>
      bookOn(salon, index, {
        startsAt: iso(times[index % 3] ?? '', day(1 + Math.floor(index / 3))),
      }),
    );
    expect(count(booked)).toEqual({ confirmed: 100 });
    const before = await salon.all();
    const results = await many(100, (index) =>
      rescheduleAppointment(serverOf(index), by(salon), before[index]?.id ?? '', {
        startsAt: at('09:00'),
      }),
    );
    expect(count(results)).toEqual({ confirmed: 1, SLOT_TAKEN: 99 });
    const after = new Map((await salon.all()).map((row) => [row.id, row]));
    for (const [index, row] of before.entries()) {
      const hasMoved = results[index]?.status === 'fulfilled';
      expect(after.get(row.id)).toEqual(
        hasMoved
          ? {
              ...row,
              ...{ startsAt: at('09:00'), endsAt: at('10:00') },
              ...{ blockedFrom: at('09:00'), blockedTo: at('10:00') },
            }
          : row,
      );
    }
    const moves = await db.withTenant(salon.tenantId, (tx) =>
      tx.appointmentEvent.count({ where: { type: 'rescheduled' } }),
    );
    expect(moves).toBe(1);
  });

  it('one appointment 100 times leaves one time and an unbroken history', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    const results = await many(100, (index) =>
      rescheduleAppointment(serverOf(index), by(salon), id, {
        startsAt: at('10:00', day(index % 7)),
      }),
    );
    expect(count(results)).toEqual({ confirmed: 100 });
    const moves = (await salon.events(id)).slice(1);
    let last = iso('09:00');
    for (const { type, data } of moves) {
      const { from, to } = data as Record<'from' | 'to', { startsAt: string }>;
      expect([type, from.startsAt]).toEqual(['rescheduled', last]);
      last = to.startsAt;
    }
    expect((await salon.find(id)).startsAt.toISOString()).toBe(last);
    expect(moves.length).toBeGreaterThanOrEqual(7);
  });

  it('refuses two who want to swap, without waiting for each other forever', async () => {
    const salon = await newSalon({ staff: 2 });
    const [first = '', second = ''] = salon.staffIds;
    const one = await salon.book({ staffId: first });
    const two = await salon.book({ staffId: second });
    const results = await many(20, (index) =>
      index % 2
        ? rescheduleAppointment(serverOf(index), by(salon), one.id, {
            ...{ startsAt: at('09:00'), staffId: second },
          })
        : rescheduleAppointment(serverOf(index), by(salon), two.id, {
            ...{ startsAt: at('09:00'), staffId: first },
          }),
    );
    // PostgreSQL would end a deadlock with another error.
    expect(count(results)).toEqual({ SLOT_TAKEN: 20 });
    expect(await salon.find(one.id)).toEqual(one);
    expect(await salon.find(two.id)).toEqual(two);
  });
});

it.each([0, 10, 50, 97])(
  'a hold that ran out goes to one of: the late payment, 98 customers. The payment is number %i',
  async (position) => {
    const salon = await newSalon();
    const hold = await salon.book({}, { status: 'held' });
    const { tenantId } = salon;
    const later = { tenantId, now: minutesLater(now, 10) };
    const results = await many(100, (index): Promise<{ status: string } | void> => {
      const server = serverOf(index);
      if (index === position) return confirmAppointment(server, later, hold.id);
      if (index === position + 1) return settleAppointment(server, later, hold.id);
      return bookOn(salon, index, {}, { now: later.now });
    });
    expect(count(results)).toEqual({ confirmed: 1, done: 1, SLOT_TAKEN: 98 });
    const rows = await salon.all();
    const active = rows.filter(({ status }) => status === 'confirmed');
    expect(active).toHaveLength(1);
    const { status } = await salon.find(hold.id);
    expect(status).toBe(active[0]?.id === hold.id ? 'confirmed' : 'expired');
    expect(rows).toHaveLength(status === 'confirmed' ? 1 : 2);
  },
);

/** Always the same numbers for the same seed (mulberry32). */
function randomFrom(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below;
  };
}

it.each([1, 2, 3])('everything at once keeps the calendar right (seed %i)', async (seed) => {
  const random = randomFrom(seed);
  const pick = <T>(items: readonly T[]) => items[random(items.length)] as T;
  const salon = await newSalon({ staff: 3, buffer: 15 });
  const { tenantId, actor } = salon;
  const ids: string[] = [];
  const problems = new Set<string>();
  let booked = 0;

  for (let wave = 0; wave < 6; wave++) {
    // Holds of earlier waves run out on the way.
    const moment = minutesLater(now, wave * 6);
    const context = { tenantId, actor: 'customer' as const, now: moment };
    const time = () => at(pick(['09:00', '09:30', '10:00', '10:30']), day(random(5)));
    // Decided before anything runs. Only who comes first still depends on the timing.
    const steps = Array.from({ length: 40 }, (_, index) => {
      const server = serverOf(index);
      const [startsAt, staffId, id] = [time(), pick(salon.staffIds), pick(ids)];
      const kind = random(20);
      if (kind < 9 || !id) {
        const status = pick(['held', 'confirmed'] as const);
        const input = { startsAt: startsAt.toISOString(), staffId: pick([null, staffId]) };
        return async () => {
          const created = await bookOn(salon, index, input, { now: moment, status });
          ids.push(created.id);
          booked++;
        };
      }
      if (kind < 11) return () => cancelAppointment(server, context, id);
      if (kind < 14) {
        return () => rescheduleAppointment(server, context, id, { startsAt, staffId });
      }
      if (kind < 16) return () => confirmAppointment(server, context, id);
      if (kind < 17) return () => settleAppointment(server, context, id);
      const isOn = random(4) > 0;
      if (kind === 17) return () => setStaffBookable(server, actor, staffId, isOn);
      if (kind === 18) return () => setStaffActive(server, actor, staffId, isOn);
      const hours = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        ...{ weekday, startMin: isOn ? 540 : 570, endMin: 720 },
      }));
      return async () => {
        const change = (acceptedOverlaps?: string) =>
          setWeeklyHours(server, { ...actor, now, acceptedOverlaps }, staffId, hours);
        // Like someone who saves anyway. It can change again in between.
        await change().catch((error: unknown) => {
          if (error instanceof OverlapsError) return change(error.overlaps.key);
          throw error;
        });
        await setPolicies(server, actor, { ...salon.policies, customersCanReschedule: isOn });
      };
    });
    for (const result of await Promise.allSettled<unknown>(steps.map((step) => step()))) {
      if (result.status === 'rejected') problems.add(codeOf(result.reason));
    }
  }

  // Only our own answers: no deadlock, no timeout, no unknown error.
  const known = ['SLOT_TAKEN', 'APPOINTMENT_NOT_CHANGEABLE', 'OVERLAPS_APPOINTMENTS'];
  expect([...problems].filter((code) => !known.includes(code))).toEqual([]);
  expect(await overlaps(salon)).toEqual([]);
  // Otherwise the test would prove nothing. How many it is depends on the timing.
  expect(booked).toBeGreaterThan(5);

  for (const { id, status, startsAt, staffId } of await salon.all()) {
    let current: { status?: string; startsAt?: string; staffId?: string | null } = {};
    for (const { type, data } of await salon.events(id)) {
      const event = data as Record<string, unknown> & typeof current;
      if (type === 'created') {
        current = { ...current, ...{ status: event.status, startsAt: event.startsAt } } as never;
      } else if (type === 'rescheduled') {
        expect(event['from']).toMatchObject({ startsAt: current.startsAt });
        current = { ...current, ...(event['to'] as object) };
      } else {
        expect(event['from']).toBe(current.status);
        const [from, to] = [current.status, type] as [AppointmentStatus, AppointmentStatus];
        expect(canChange(from, to)).toBe(true);
        current.status = type;
      }
    }
    expect({ status, startsAt: startsAt.toISOString() }).toEqual({
      ...{ status: current.status, startsAt: current.startsAt },
    });
    if (current.staffId) expect(staffId).toBe(current.staffId);
  }
});
