import { afterAll, describe, expect, it } from 'vitest';
import {
  addTimeOff,
  decideTimeOff,
  findAvailability,
  saveHoliday,
  setOverride,
  setServiceActive,
  setStaffActive,
  setStaffBookable,
} from '../src/index.js';
import { at, cleanUp, DAY, db, minutesLater, newSalon, now } from './salon.js';

afterAll(cleanUp);

const all = ['09:00', '09:30', '10:00', '10:30', '11:00'];
const hours = (startMin: number, endMin: number) => ({ startMin, endMin });
const day = { startsOn: DAY, endsOn: DAY, reason: null };

it('offers the hours of the staff, on the interval of the business', async () => {
  const salon = await newSalon();
  expect(await salon.times()).toEqual(all);
});

it('shows what several people have free once, with their IDs in calendar order', async () => {
  const salon = await newSalon({ staff: 2 });
  await salon.book({ startsAt: at('09:00').toISOString() });
  const query = { tenantId: salon.tenantId, serviceId: salon.serviceId, now };
  const slots = await findAvailability(db, { ...query, staffId: null, from: DAY, to: DAY });
  expect(slots.map(({ staffIds }) => staffIds)).toEqual([
    [salon.staffIds[1]],
    [salon.staffIds[1]],
    ...[salon.staffIds, salon.staffIds, salon.staffIds],
  ]);
});

it('uses overrides and only approved time off, also of the whole business', async () => {
  const salon = await newSalon({ staff: 2 });
  const actor = { ...salon.actor, now };
  const [first = '', second = ''] = salon.staffIds;
  const timeOff = await addTimeOff(db, actor, first, { ...day, ...hours(540, 600) });
  expect(await salon.times({ staffId: first })).toEqual(['10:00', '10:30', '11:00']);
  expect(await salon.times({ staffId: second })).toEqual(all);

  // As if a person with the role staff had asked for it.
  const setStatus = (status: 'pending') =>
    db.withTenant(salon.tenantId, (tx) =>
      tx.timeOff.update({ where: { id: timeOff.id }, data: { status } }),
    );
  await setStatus('pending');
  expect(await salon.times({ staffId: first })).toEqual(all);
  await decideTimeOff(db, actor, timeOff.id, 'declined');
  expect(await salon.times({ staffId: first })).toEqual(all);

  await setOverride(db, actor, first, { date: DAY, shifts: [hours(840, 900)] });
  expect(await salon.times({ staffId: first })).toEqual(['14:00']);
  await saveHoliday(db, actor, null, { ...day, startMin: null, endMin: null });
  expect(await salon.times({ staffId: null })).toEqual([]);
});

it('counts confirmed appointments and holds with their buffers, until a hold runs out', async () => {
  const salon = await newSalon({ buffer: 30 });
  expect(await salon.times()).toEqual(['09:00', '09:30', '10:00', '10:30']);
  const { holdExpiresAt } = await salon.book({}, { status: 'held' });
  expect(holdExpiresAt).toEqual(minutesLater(now, 10));
  expect(await salon.times()).toEqual(['10:30']);
  expect(await salon.times({ now: minutesLater(now, 9) })).toEqual(['10:30']);
  expect(await salon.times({ now: minutesLater(now, 10) })).toHaveLength(4);
});

describe('leaves out', () => {
  it('people who are archived, not bookable or do not offer the service', async () => {
    const salon = await newSalon({ staff: 3 });
    const [first = '', second = '', third = ''] = salon.staffIds;
    const other = await salon.addStaff([]);
    await setStaffActive(db, salon.actor, first, false);
    await setStaffBookable(db, salon.actor, second, false);
    for (const staffId of [first, second, other]) {
      expect(await salon.times({ staffId })).toEqual([]);
      await expect(salon.book({ staffId })).rejects.toMatchObject({ code: 'SLOT_TAKEN' });
    }
    expect((await salon.book({ staffId: null })).staffId).toBe(third);
  });

  it('archived services', async () => {
    const salon = await newSalon();
    await setServiceActive(db, salon.actor, salon.serviceId, false);
    await expect(salon.times()).rejects.toMatchObject({ code: 'SERVICE_NOT_FOUND' });
    await expect(salon.book()).rejects.toMatchObject({ code: 'SERVICE_NOT_FOUND' });
  });

  it('everything of other businesses', async () => {
    const [salon, other] = [await newSalon(), await newSalon()];
    await other.book();
    expect(await salon.times()).toEqual(all);
    expect(await salon.times({ staffId: other.staffId })).toEqual([]);
    await expect(salon.book({ staffId: other.staffId })).rejects.toMatchObject({
      code: 'SLOT_TAKEN',
    });
    await expect(salon.book({ serviceId: other.serviceId })).rejects.toMatchObject({
      code: 'SERVICE_NOT_FOUND',
    });
  });
});
