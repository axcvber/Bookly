import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  cancelAppointment,
  cancelByToken,
  createStaff,
  findTimesToMove,
  getManagedAppointment,
  manageToken,
  moveByToken,
  saveHoliday,
  setPolicies,
  setServiceActive,
  setStaffActive,
  updateService,
} from '../src/index.js';
import { changeStatus } from '../src/appointment-states.js';
import { at, cleanUp, DAY, db, linkSecret, minutesLater, newSalon, now } from './salon.js';

afterAll(cleanUp);

const iso = (time: string, date = DAY) => at(time, date).toISOString();
const code = (expected: string) => ({ code: expected });
const limit = at('09:00', '2098-06-09');

async function bookedSalon(options: Parameters<typeof newSalon>[0] = {}) {
  const salon = await newSalon(options);
  const appointment = await salon.book();
  const token = manageToken(linkSecret, appointment.id);
  return {
    ...{ ...salon, appointment, token },
    show: (when = now) => getManagedAppointment(db, token, when),
    timesToMove: async ({ staffId = salon.staffId, date = DAY, when = now } = {}) => {
      const { times, nextDate } = await findTimesToMove(
        ...([db, token, { staffId, from: date, to: date }, when] as const),
      );
      return { times: times.map((time) => time.slice(11, 16)), nextDate };
    },
    move: (time: string, staffId = salon.staffId, when = now) =>
      moveByToken(db, token, { startsAt: iso(time), staffId }, when),
    cancel: (when = now) => cancelByToken(db, token, when),
  };
}

describe('the link of an appointment', () => {
  it('says what is still possible, exactly at the limits', async () => {
    const { show } = await bookedSalon();
    expect(await show()).toMatchObject({
      ...{ state: 'upcoming', isFree: true, canCancel: true, canMove: true },
      ...{ startsAt: iso('09:00'), freeUntil: limit.toISOString() },
    });
    expect(await show(limit)).toMatchObject({ isFree: true, canMove: true });
    const late = await show(minutesLater(limit, 1));
    expect(late).toMatchObject({ isFree: false, canCancel: true, canMove: false });
    expect(late.staffChoices).toEqual([]);
    const started = { state: 'over', canCancel: false, canMove: false };
    expect(await show(at('09:00'))).toMatchObject(started);
  });

  it('ends at the start, also when changes are free until then', async () => {
    const { show, move } = await bookedSalon({ policies: { freeCancellationMin: 0 } });
    expect(await show(minutesLater(at('09:00'), -1))).toMatchObject({ canMove: true });
    expect(await show(at('09:00'))).toMatchObject({ canMove: false, state: 'over' });
    const late = move('10:00', undefined, at('09:00'));
    await expect(late).rejects.toMatchObject(code('APPOINTMENT_NOT_CHANGEABLE'));
  });

  it('never says who the customer is', async () => {
    const salon = await newSalon();
    const email = `${randomUUID()}@bookly.test`;
    const customer = { name: 'Freja Lund', email, phone: '+45 12 34 56 78' };
    await salon.book({ customer });
    // Someone else who only knows the email.
    const second = { name: 'Nobody', email, phone: null };
    const { id } = await salon.book({ customer: second, startsAt: iso('10:00') });
    const seen = await getManagedAppointment(db, manageToken(linkSecret, id), now);
    expect(JSON.stringify(seen)).not.toMatch(/Freja|bookly\.test|12 34/);
  });

  it('calls a no-show only over, and knows holds and cancelled ones', async () => {
    const { show, tenantId, appointment, book } = await bookedSalon();
    await db.withTenant(tenantId, (tx) =>
      changeStatus(tx, appointment.id, 'no_show', { actor: 'system', now }),
    );
    expect((await show()).state).toBe('over');
    const held = await book({ startsAt: iso('10:00') }, { status: 'held' });
    const token = manageToken(linkSecret, held.id);
    const state = async (when: Date) => (await getManagedAppointment(db, token, when)).state;
    expect(await state(now)).toBe('held');
    expect(await state(minutesLater(now, 10))).toBe('expired');
    const other = await bookedSalon();
    await other.cancel();
    expect(await other.show()).toMatchObject({ state: 'cancelled', canMove: false });
  });

  it('answers the same for every wrong link', async () => {
    const { token } = await bookedSalon();
    const input = { startsAt: iso('10:00'), staffId: randomUUID() };
    const range = { staffId: randomUUID(), from: DAY, to: DAY };
    for (const wrong of ['', 'x', token.slice(1), `${token}=`, token.toLowerCase()]) {
      for (const use of [
        () => getManagedAppointment(db, wrong, now),
        () => findTimesToMove(db, wrong, range, now),
        () => cancelByToken(db, wrong, now),
        () => moveByToken(db, wrong, input, now),
      ]) {
        await expect(use()).rejects.toMatchObject(code('APPOINTMENT_NOT_FOUND'));
      }
    }
  });
});

describe('times to move to', () => {
  it('may overlap the old time, but leave it out for the same person', async () => {
    const { timesToMove, book, staffIds } = await bookedSalon({ staff: 2 });
    expect((await timesToMove()).times).toEqual(['09:30', '10:00', '10:30', '11:00']);
    expect((await timesToMove({ staffId: staffIds[1] })).times).toHaveLength(5);
    await book({ startsAt: iso('11:00') });
    expect((await timesToMove()).times).toEqual(['09:30', '10:00']);
  });

  it('use the length that was booked, also of a service that is archived', async () => {
    const { timesToMove, actor, serviceId, haircut, move, find, appointment } = await bookedSalon();
    await updateService(db, actor, serviceId, { ...haircut, durationMin: 180 });
    await setServiceActive(db, actor, serviceId, false);
    const { times } = await timesToMove();
    expect(times).toEqual(['09:30', '10:00', '10:30', '11:00']);
    await move('11:00');
    expect(await find(appointment.id)).toMatchObject({ endsAt: at('12:00'), priceMinor: 8500 });
  });

  it('follow the policies, and say which date is next', async () => {
    const { timesToMove, actor, policies } = await bookedSalon();
    const closed = { startsOn: DAY, endsOn: '2098-06-20', startMin: null, endMin: null };
    const { key } = await saveHoliday(db, { ...actor, now }, null, {
      ...closed,
      reason: null,
    }).then(
      () => ({ key: undefined }),
      (error: { overlaps: { key: string } }) => error.overlaps,
    );
    const accepted = { ...actor, now, acceptedOverlaps: key };
    await saveHoliday(db, accepted, null, { ...closed, reason: null });
    expect(await timesToMove()).toEqual({ times: [], nextDate: '2098-06-21' });
    await setPolicies(db, actor, { ...policies, maxDaysAhead: 10 });
    expect(await timesToMove()).toEqual({ times: [], nextDate: null });
  });

  it('are refused when it cannot move', async () => {
    const { timesToMove } = await bookedSalon();
    const late = timesToMove({ when: minutesLater(limit, 1) });
    await expect(late).rejects.toMatchObject(code('APPOINTMENT_NOT_CHANGEABLE'));
  });
});

describe('moving with the link', () => {
  it('goes to someone else who offers the service, and to nobody else', async () => {
    const salon = await bookedSalon({ staff: 2 });
    const { move, show, find, appointment, staffIds, actor } = salon;
    const [, second = ''] = staffIds;
    const person = { name: 'Soren', title: null, membershipId: null, serviceIds: [] };
    const { id: unskilled } = await createStaff(db, actor, person);
    expect((await show()).staffChoices.map(({ id }) => id)).toEqual(staffIds);
    const other = await newSalon();
    for (const wrong of [unskilled, other.staffId, randomUUID()]) {
      await expect(move('10:00', wrong)).rejects.toMatchObject(code('SLOT_TAKEN'));
    }
    await move('09:00', second);
    expect(await find(appointment.id)).toMatchObject({ staffId: second, startsAt: at('09:00') });
  });

  it('still works when the person has left', async () => {
    const { move, show, actor, staffId, staffIds } = await bookedSalon({ staff: 2 });
    await setStaffActive(db, actor, staffId, false);
    const [, second = ''] = staffIds;
    const { staff, staffChoices } = await show();
    expect(staff.id).toBe(staffId);
    expect(staffChoices.map(({ id }) => id)).toEqual([second]);
    await move('09:00', second);
    expect((await show()).staff.id).toBe(second);
  });

  it('is refused by the policy from the time of booking', async () => {
    const strict = await bookedSalon({ policies: { customersCanReschedule: false } });
    await setPolicies(db, strict.actor, { ...strict.policies, customersCanReschedule: true });
    expect(await strict.show()).toMatchObject({ canMove: false, isFree: true, canCancel: true });
    await expect(strict.move('10:00')).rejects.toMatchObject(code('APPOINTMENT_NOT_CHANGEABLE'));
  });
});

it('cancelling and moving at the same moment never loses the cancellation', async () => {
  for (let round = 0; round < 10; round++) {
    const { move, cancel, find, appointment, events } = await bookedSalon();
    const [moved, cancelled] = await Promise.allSettled([move('10:00'), cancel()]);
    expect(cancelled.status).toBe('fulfilled');
    const { status, startsAt } = await find(appointment.id);
    expect(status).toBe('cancelled');
    expect(startsAt).toEqual(moved.status === 'fulfilled' ? at('10:00') : at('09:00'));
    const types = (await events(appointment.id)).map(({ type }) => type);
    expect(types).toHaveLength(moved.status === 'fulfilled' ? 3 : 2);
  }
}, 60_000);

it('cancels once, also when the business was faster', async () => {
  const { cancel, tenantId, actor, appointment, events } = await bookedSalon();
  const user = `user:${actor.userId}` as const;
  await cancelAppointment(db, { tenantId, actor: user, now }, appointment.id);
  await cancel();
  expect(await events(appointment.id)).toHaveLength(2);
  const other = await bookedSalon();
  await expect(other.cancel(at('09:00'))).rejects.toMatchObject(code('APPOINTMENT_NOT_CHANGEABLE'));
});
