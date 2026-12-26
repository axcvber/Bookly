import { randomUUID } from 'node:crypto';
import type { Overlaps, SaveTimeOffInput, Shift } from '@bookly/shared';
import { afterAll, describe, expect, it } from 'vitest';
import {
  addTimeOff,
  cancelAppointment,
  createAppointment,
  decideTimeOff,
  getSchedule,
  OverlapsError,
  removeOverride,
  removeTimeOff,
  saveHoliday,
  setOverride,
  setWeeklyHours,
  updateTimeOff,
} from '../src/index.js';
import { at, cleanUp, database, DAY, db, minutesLater, newSalon, now } from './salon.js';

afterAll(cleanUp);

const everyDay = (...shifts: Shift[]) =>
  [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => shifts.map((shift) => ({ weekday, ...shift })));
const usual = { startMin: 540, endMin: 720 };
const fromTen = { startMin: 600, endMin: 720 };
const off = (changes: Partial<SaveTimeOffInput> = {}): SaveTimeOffInput => ({
  ...{ startsOn: DAY, endsOn: DAY, startMin: null, endMin: null, reason: null },
  ...changes,
});

/** The appointments that a change would leave outside, or null when it was saved. */
async function overlapsOf(change: Promise<unknown>): Promise<Overlaps | null> {
  try {
    await change;
    return null;
  } catch (error) {
    if (error instanceof OverlapsError) return error.overlaps;
    throw error;
  }
}

/** With someone who is booked from 09:00 to 10:00. */
async function bookedSalon(options: Parameters<typeof newSalon>[0] = {}) {
  const salon = await newSalon(options);
  const appointment = await salon.book();
  const actor = { ...salon.actor, now };
  const hours = (shifts: Shift[], acceptedOverlaps?: string) =>
    setWeeklyHours(db, { ...actor, acceptedOverlaps }, salon.staffId, everyDay(...shifts));
  const schedule = () => getSchedule(db, actor, salon.staffId);
  return { ...salon, actor, appointment, hours, schedule };
}

describe('weekly hours', () => {
  it('are refused with a list, change nothing, and are saved with its key', async () => {
    const { hours, schedule, find, appointment } = await bookedSalon();
    const before = await schedule();
    const overlaps = await overlapsOf(hours([fromTen]));
    expect(overlaps).toEqual({
      ...{ count: 1, key: expect.any(String) as string, timezone: 'UTC' },
      first: [
        {
          ...{ startsAt: at('09:00').toISOString(), endsAt: at('10:00').toISOString() },
          ...{ service: 'Haircut', customer: 'Freja', staff: 'Maren' },
        },
      ],
    });
    expect(await schedule()).toEqual(before);
    expect(await overlapsOf(hours([fromTen], 'something else'))).toEqual(overlaps);
    expect(await overlapsOf(hours([fromTen], overlaps?.key))).toBeNull();
    expect((await schedule()).hours[0]).toMatchObject(fromTen);
    // Never cancelled by itself.
    expect(await find(appointment.id)).toEqual(appointment);
    // It was outside already, so the next change does not ask again.
    expect(await overlapsOf(hours([{ startMin: 630, endMin: 720 }]))).toBeNull();
  });

  it('are saved at once when everything still fits', async () => {
    const { hours } = await bookedSalon();
    expect(await overlapsOf(hours([{ startMin: 540, endMin: 600 }]))).toBeNull();
    expect(await overlapsOf(hours([usual]))).toBeNull();
  });

  it('count the buffers, and a break in the middle', async () => {
    const { hours } = await bookedSalon({ buffer: 15 });
    expect(await overlapsOf(hours([{ startMin: 540, endMin: 614 }]))).toMatchObject({ count: 1 });
    expect(await overlapsOf(hours([{ startMin: 540, endMin: 615 }]))).toBeNull();
    const lunch = [
      { startMin: 540, endMin: 570 },
      { startMin: 580, endMin: 720 },
    ];
    expect(await overlapsOf(hours(lunch))).toMatchObject({ count: 1 });
  });

  it('ask again when someone booked or cancelled in between', async () => {
    const salon = await bookedSalon();
    const { hours, tenantId, appointment } = salon;
    const first = await overlapsOf(hours([]));
    await salon.book({ startsAt: at('10:00').toISOString() });
    const second = await overlapsOf(hours([], first?.key));
    expect(second?.count).toBe(2);
    await cancelAppointment(db, { tenantId, actor: 'customer', now }, appointment.id);
    const third = await overlapsOf(hours([], second?.key));
    expect(third?.count).toBe(1);
    expect(await overlapsOf(hours([], third?.key))).toBeNull();
  });

  it('never miss a booking at the same moment', async () => {
    const salon = await newSalon();
    const actor = { ...salon.actor, now };
    for (let round = 0; round < 10; round++) {
      await setWeeklyHours(db, actor, salon.staffId, everyDay(usual));
      const date = `2098-06-${20 + round}`;
      const startsAt = at('09:00', date).toISOString();
      const close = { date, shifts: [] };
      const [booked, closed] = await Promise.allSettled([
        createAppointment(db, salon.context, salon.request({ startsAt })),
        setOverride(db, actor, salon.staffId, close),
      ]);
      // Whoever was first: nobody is booked on a day that closed without a warning.
      expect([booked.status, closed.status].toSorted()).toEqual(['fulfilled', 'rejected']);
    }
  });

  it('look only at what still takes time', async () => {
    const salon = await newSalon();
    const actor = { ...salon.actor, now };
    const { id } = await salon.book();
    await cancelAppointment(db, { ...actor, actor: 'customer' }, id);
    const { startsAt } = await salon.book({}, { status: 'held' });
    const close = (when: Date) =>
      overlapsOf(setWeeklyHours(db, { ...actor, now: when }, salon.staffId, []));
    expect(startsAt).toEqual(at('09:00'));
    // The hold counts until it runs out.
    expect(await close(minutesLater(now, 9))).toMatchObject({ count: 1 });
    expect(await close(minutesLater(now, 10))).toBeNull();
  });

  it('leave out what is over', async () => {
    const { actor, staffId } = await bookedSalon();
    const close = (when: Date) =>
      overlapsOf(setWeeklyHours(db, { ...actor, now: when }, staffId, []));
    expect(await close(at('09:59'))).toMatchObject({ count: 1 });
    expect(await close(at('10:00'))).toBeNull();
  });

  it('list the first 50 and count all', async () => {
    const salon = await newSalon();
    for (let day = 0; day < 51; day++) {
      const date = new Date(Date.UTC(2098, 5, 10 + day)).toISOString().slice(0, 10);
      await salon.book({ startsAt: at('09:00', date).toISOString() });
    }
    const change = setWeeklyHours(db, { ...salon.actor, now }, salon.staffId, []);
    const overlaps = await overlapsOf(change);
    expect(overlaps?.count).toBe(51);
    expect(overlaps?.first).toHaveLength(50);
    expect(overlaps?.first[0]?.startsAt).toBe(at('09:00').toISOString());
  });
});

describe('one day', () => {
  it('warns when it closes, and when its longer hours go away', async () => {
    const { actor, staffId, hours, book } = await bookedSalon();
    const set = (shifts: Shift[]) => setOverride(db, actor, staffId, { date: DAY, shifts });
    expect(await overlapsOf(set([]))).toMatchObject({ count: 1 });
    expect(await overlapsOf(set([{ startMin: 540, endMin: 900 }]))).toBeNull();
    await book({ startsAt: at('13:00').toISOString() });
    expect(await overlapsOf(hours([fromTen]))).toBeNull();
    const remove = (acceptedOverlaps?: string) =>
      removeOverride(db, { ...actor, acceptedOverlaps }, staffId, DAY);
    const overlaps = await overlapsOf(remove());
    expect(overlaps?.first.map(({ startsAt }) => startsAt.slice(11, 16))).toEqual([
      '09:00',
      '13:00',
    ]);
    expect(await overlapsOf(remove(overlaps?.key))).toBeNull();
  });
});

describe('time off', () => {
  it('warns when it is added, longer or approved, but not when it goes away', async () => {
    const { actor, staffId, schedule } = await bookedSalon();
    const add = (input: SaveTimeOffInput) => addTimeOff(db, actor, staffId, input);
    expect(await overlapsOf(add(off()))).toMatchObject({ count: 1 });
    expect(await overlapsOf(add(off({ startMin: 570, endMin: 580 })))).toMatchObject({ count: 1 });
    expect((await schedule()).timeOff).toEqual([]);

    const late = off({ startMin: 600, endMin: 720 });
    const { id: timeOffId } = await add(late);
    const ref = { staffId, timeOffId };
    const update = (acceptedOverlaps?: string) =>
      updateTimeOff(db, { ...actor, acceptedOverlaps }, ref, off());
    const overlaps = await overlapsOf(update());
    expect((await schedule()).timeOff).toMatchObject([{ startMin: 600 }]);
    expect(await overlapsOf(update(overlaps?.key))).toBeNull();
    expect(await overlapsOf(updateTimeOff(db, actor, ref, late))).toBeNull();
    expect(await overlapsOf(removeTimeOff(db, actor, ref))).toBeNull();
  });

  it('says nothing to people who ask for it, and lists them for who approves', async () => {
    const salon = await bookedSalon();
    const { actor, staffId, tenantId } = salon;
    const userId = await database.createUser();
    await db.withTenant(tenantId, async (tx) => {
      const { id: membershipId } = await tx.membership.create({
        data: { tenantId, userId, email: `${randomUUID()}@bookly.test`, role: 'staff' },
      });
      await tx.staff.update({ where: { id: staffId }, data: { membershipId } });
    });
    const asked = await addTimeOff(db, { tenantId, userId, now }, staffId, off());
    expect(asked.status).toBe('pending');
    const decide = (status: 'approved' | 'declined', acceptedOverlaps?: string) =>
      decideTimeOff(db, { ...actor, acceptedOverlaps }, asked.id, status);
    const overlaps = await overlapsOf(decide('approved'));
    expect(overlaps?.count).toBe(1);
    expect((await salon.schedule()).timeOff).toMatchObject([{ status: 'pending' }]);
    expect(await overlapsOf(decide('approved', overlaps?.key))).toBeNull();
    // Only so that the clean-up can delete the account.
    await database.cleanUp([userId]);
  });
});

describe('holidays', () => {
  it('look at everyone, and at nobody in another business', async () => {
    const salon = await newSalon({ staff: 2 });
    const other = await bookedSalon();
    const actor = { ...salon.actor, now };
    const save = (id: string | null, input: SaveTimeOffInput, acceptedOverlaps?: string) =>
      saveHoliday(db, { ...actor, acceptedOverlaps }, id, input);
    const { id } = await save(null, off());
    await save(id, off({ startMin: 0, endMin: 60 }));
    for (const staffId of salon.staffIds) await salon.book({ staffId });
    const overlaps = await overlapsOf(save(id, off()));
    expect(overlaps?.count).toBe(2);
    expect(await overlapsOf(save(id, off(), overlaps?.key))).toBeNull();
    expect((await other.find(other.appointment.id)).status).toBe('confirmed');
  });
});
