import { addTestAppointment } from '@bookly/db/testing';
import { addDays } from '@bookly/shared';
import { afterAll, describe, expect, it } from 'vitest';
import {
  addTimeOff,
  cancelAppointment,
  getCalendar,
  moveStaff,
  saveHoliday,
  setOverride,
  setStaffActive,
} from '../src/index.js';
import { at, cleanUp, DAY, db, minutesLater, newSalon, now } from './salon.js';

afterAll(cleanUp);

type Salon = Awaited<ReturnType<typeof newSalon>>;
const wholeDay = { startMin: null, endMin: null, reason: 'Something about my health' };

const open = (
  { actor }: Salon,
  { moment = now, ...query }: { from?: string; to?: string; staffId?: string; moment?: Date } = {},
) => getCalendar(db, { ...actor, now: moment }, { from: DAY, to: query.from ?? DAY, ...query });

const add = (
  { tenantId, staffId }: Salon,
  startsAt: string,
  endsAt: string,
  status: 'confirmed' | 'completed' | 'no_show' | 'expired' = 'confirmed',
) =>
  addTestAppointment(db, {
    ...{ tenantId, staffId, status },
    ...{ startsAt: new Date(startsAt), endsAt: new Date(endsAt) },
  });

describe('the staff', () => {
  it('are in calendar order, and archived people only while they have appointments', async () => {
    const salon = await newSalon({ staff: 3 });
    const [first = '', second = '', third = ''] = salon.staffIds;
    await moveStaff(db, salon.actor, third, 'up');
    await salon.book({ staffId: first });
    await setStaffActive(db, salon.actor, first, false);
    const ids = async (query = {}) => (await open(salon, query)).staff.map(({ id }) => id);
    expect(await ids()).toEqual([third, second, first]);
    expect(await ids({ from: addDays(DAY, 1) })).toEqual([third, second]);
  });

  it('are always complete, also when only one of them is shown', async () => {
    const salon = await newSalon({ staff: 2 });
    const [first = '', second = ''] = salon.staffIds;
    await salon.book({ staffId: first });
    const { id } = await salon.book({ staffId: second });
    const calendar = await open(salon, { staffId: second });
    expect(calendar.staff.map((person) => person.id)).toEqual([first, second]);
    expect(calendar.appointments.map((appointment) => appointment.id)).toEqual([id]);
  });

  it('of another business do not exist', async () => {
    const [salon, other] = [await newSalon(), await newSalon()];
    await other.book();
    await expect(open(salon, { staffId: other.staffId })).rejects.toThrow('does not exist');
    expect((await open(salon)).appointments).toEqual([]);
  });
});

describe('the appointments', () => {
  it('have everything the calendar shows, with their buffers', async () => {
    const salon = await newSalon({ buffer: 15 });
    const { id, customerId } = await salon.book({
      customer: { name: 'Freja', email: 'freja@bookly.test', phone: '+45 1' },
    });
    expect((await open(salon)).appointments).toEqual([
      {
        ...{ id, staffId: salon.staffId, status: 'confirmed', holdExpiresAt: null },
        ...{ startsAt: `${DAY}T09:00:00.000Z`, endsAt: `${DAY}T10:00:00.000Z` },
        ...{ blockedFrom: `${DAY}T09:00:00.000Z`, blockedTo: `${DAY}T10:15:00.000Z` },
        ...{ serviceId: salon.serviceId, service: 'Haircut', priceMinor: 8500, currency: 'EUR' },
        paidMinor: 0,
        customer: {
          ...{ id: customerId, name: 'Freja', phone: '+45 1' },
          ...{ hasEmail: true, email: 'freja@bookly.test' },
        },
      },
    ]);
  });

  it('are shown in every state, except when they expired', async () => {
    const salon = await newSalon();
    const cancelled = await salon.book();
    const context = { ...salon.actor, actor: 'system', now } as const;
    await cancelAppointment(db, context, cancelled.id);
    const held = await salon.book({}, { status: 'held' });
    await add(salon, `${DAY}T13:00Z`, `${DAY}T14:00Z`, 'completed');
    await add(salon, `${DAY}T14:00Z`, `${DAY}T15:00Z`, 'no_show');
    await add(salon, `${DAY}T15:00Z`, `${DAY}T16:00Z`, 'expired');
    const states = async (moment: Date) =>
      (await open(salon, { moment })).appointments.map(({ status }) => status).toSorted();
    expect(await states(now)).toEqual(['cancelled', 'completed', 'held', 'no_show']);
    // It ran out, but no worker has noticed yet.
    expect(held.holdExpiresAt).toEqual(minutesLater(now, 10));
    expect(await states(minutesLater(now, 10))).toEqual(['cancelled', 'completed', 'no_show']);
  });

  it.each([
    // [time zone, start, end, the dates it is on]
    ['UTC', '2098-06-10T23:30Z', '2098-06-11T00:30Z', ['2098-06-10', '2098-06-11']],
    ['UTC', '2098-06-10T23:00Z', '2098-06-11T00:00Z', ['2098-06-10']],
    ['Pacific/Kiritimati', '2098-06-09T10:00Z', '2098-06-09T11:00Z', ['2098-06-10']],
    ['Pacific/Pago_Pago', '2098-06-11T10:00Z', '2098-06-11T11:00Z', ['2098-06-10']],
    // The days on which the clocks change, from their first to their last hour.
    ['Europe/Copenhagen', '2098-03-29T23:00Z', '2098-03-30T00:00Z', ['2098-03-30']],
    ['Europe/Copenhagen', '2098-03-30T21:00Z', '2098-03-30T22:00Z', ['2098-03-30']],
    ['Europe/Copenhagen', '2098-10-25T22:00Z', '2098-10-25T23:00Z', ['2098-10-26']],
    ['Europe/Copenhagen', '2098-10-26T22:00Z', '2098-10-26T23:00Z', ['2098-10-26']],
  ])('in %s from %s to %s are on %j', async (timezone, startsAt, endsAt, dates) => {
    const salon = await newSalon({ timezone });
    const first = dates[0] ?? '';
    await add(salon, startsAt, endsAt);
    for (const date of [-2, -1, 0, 1, 2].map((days) => addDays(first, days))) {
      const { appointments } = await open(salon, { from: date });
      expect(appointments, date).toHaveLength(dates.includes(date) ? 1 : 0);
    }
  });
});

describe('time off', () => {
  it('is only shown when it is approved, with holidays, and never says why', async () => {
    const salon = await newSalon({ staff: 2 });
    const actor = { ...salon.actor, now };
    const [first = '', second = ''] = salon.staffIds;
    const week = { startsOn: addDays(DAY, -3), endsOn: DAY };
    await addTimeOff(db, actor, first, { ...week, ...wholeDay });
    const waiting = await addTimeOff(db, actor, second, { ...week, ...wholeDay });
    await db.withTenant(salon.tenantId, (tx) =>
      tx.timeOff.update({ where: { id: waiting.id }, data: { status: 'pending' } }),
    );
    await saveHoliday(db, actor, null, { startsOn: DAY, endsOn: DAY, ...wholeDay });
    const calendar = await open(salon);
    expect(calendar.timeOff).toEqual([
      { staffId: first, ...week, startMin: null, endMin: null },
      { staffId: null, startsOn: DAY, endsOn: DAY, startMin: null, endMin: null },
    ]);
    expect(JSON.stringify(calendar)).not.toContain('health');
    expect((await open(salon, { staffId: second })).timeOff).toHaveLength(1);
    expect((await open(salon, { from: addDays(DAY, 1) })).timeOff).toEqual([]);
  });
});

it('says from when to when people work, with overrides', async () => {
  const salon = await newSalon({ staff: 2 });
  const actor = { ...salon.actor, now };
  const [first = '', second = ''] = salon.staffIds;
  expect((await open(salon)).hours).toEqual({ startMin: 540, endMin: 720 });
  const shifts = [
    { startMin: 480, endMin: 600 },
    { startMin: 660, endMin: 1080 },
  ];
  await setOverride(db, actor, first, { date: DAY, shifts });
  expect((await open(salon)).hours).toEqual({ startMin: 480, endMin: 1080 });
  expect((await open(salon, { staffId: second })).hours).toEqual({ startMin: 540, endMin: 720 });
  await setOverride(db, actor, first, { date: DAY, shifts: [] });
  expect((await open(salon, { staffId: first })).hours).toBeNull();
  const week = { from: DAY, to: addDays(DAY, 6), staffId: first };
  expect((await open(salon, week)).hours).toEqual({ startMin: 540, endMin: 720 });
});

it('knows the date where the business is', async () => {
  const salon = await newSalon({ timezone: 'Pacific/Kiritimati' });
  const { today, timezone } = await open(salon, { moment: at('11:00') });
  expect({ today, timezone }).toEqual({ today: addDays(DAY, 1), timezone: 'Pacific/Kiritimati' });
});
