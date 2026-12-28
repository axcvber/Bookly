import type { Appointment, AppointmentStatus, TenantTx } from '@bookly/db';
import { DomainError } from './errors.js';
import { lockAppointment } from './lock.js';
import { planBooked, planCancelled } from './notifications.js';

/** Who does something, as the events store it. Never a name. */
export type AppointmentActor = 'customer' | 'system' | `user:${string}`;

const next: Record<AppointmentStatus, AppointmentStatus[]> = {
  held: ['confirmed', 'expired'],
  // A payment that arrives late, when the time is still free.
  expired: ['confirmed'],
  confirmed: ['cancelled', 'completed', 'no_show'],
  completed: ['no_show'],
  cancelled: [],
  // Marked by mistake. Confirmed again while it is not over, because it needs its time.
  no_show: ['confirmed', 'completed'],
};

export const canChange = (from: AppointmentStatus, to: AppointmentStatus): boolean =>
  next[from].includes(to);

/** Waits for others who change it, so what it returns stays true in this transaction. */
export async function readLocked(tx: TenantTx, id: string): Promise<Appointment> {
  await lockAppointment(tx, id);
  const appointment = await tx.appointment.findUnique({ where: { id } });
  if (!appointment) {
    throw new DomainError('APPOINTMENT_NOT_FOUND', 'This appointment does not exist.');
  }
  return appointment;
}

/**
 * The only place that changes a status. Safe to repeat: the second time nothing
 * changes, and there is no second event or email.
 */
export async function changeStatus(
  tx: TenantTx,
  id: string,
  to: AppointmentStatus,
  {
    actor,
    now,
    data = {},
  }: { actor: AppointmentActor; now: Date; data?: Record<string, string | boolean> },
): Promise<Appointment> {
  const { tenantId, status: from, ...before } = await readLocked(tx, id);
  if (from === to) return { ...before, tenantId, status: from };
  if (!canChange(from, to)) throw notChangeable();
  const after = await tx.appointment.update({ where: { id }, data: { status: to } });
  await tx.appointmentEvent.create({
    data: { tenantId, appointmentId: id, type: to, actor, data: { ...data, from } },
  });
  // Not after a no-show that was a mistake: they know about it.
  const isBooked = to === 'confirmed' && (from === 'held' || from === 'expired');
  if (isBooked) await planBooked(tx, after, { actor, now });
  if (to === 'cancelled') await planCancelled(tx, after, { actor, now });
  return after;
}

export const notChangeable = () =>
  new DomainError('APPOINTMENT_NOT_CHANGEABLE', 'This appointment can no longer be changed.');
