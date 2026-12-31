import type { ManageResponse } from '@bookly/shared';
import { expect, it } from 'vitest';
import { cancelText, changesText, describeTime } from './texts';

const appointment = {
  ...{ startsAt: '2027-01-05T09:00:00.000Z', endsAt: '2027-01-05T09:45:00.000Z' },
  ...{ freeUntil: '2027-01-04T09:00:00.000Z', isFree: true, canMove: true, canCancel: true },
  policies: { freeCancellationMin: 1440, customersCanReschedule: true, keepsLatePayment: true },
  business: { timezone: 'Europe/Copenhagen', today: '2026-12-28' },
} as ManageResponse;

it('shows times where the business is', () => {
  expect(describeTime(appointment)).toEqual({ day: 'Tue 5 January 2027', time: '10:00–10:45' });
});

it('says what can still change', () => {
  expect(changesText(appointment)).toBe(
    'Free cancellation until Mon 4 January 2027, 10:00. You can move your appointment until then.',
  );
  expect(changesText({ ...appointment, canMove: false })).toContain('To move your appointment,');
  const policies = { freeCancellationMin: 0, customersCanReschedule: true, keepsLatePayment: true };
  expect(changesText({ ...appointment, policies })).toContain('until your appointment starts.');
  const late = { ...appointment, isFree: false, canMove: false };
  expect(changesText(late)).toContain('Free cancellation ended on Mon 4 January 2027, 10:00.');
  expect(cancelText(appointment)).toContain('Cancelling is free.');
  expect(cancelText(late)).toContain('may ask you to pay');
});

it('says what happens to a payment', () => {
  const paid = {
    ...{ ...appointment, paidMinor: 2000, currency: 'EUR' },
    business: { ...appointment.business, name: 'Atelier Nord' },
  };
  expect(changesText(paid)).toContain('If you cancel later, what you paid online is not refunded.');
  expect(cancelText(paid)).toBe(
    'Atelier Nord has to refund what you paid online, €20, to you. You cannot undo this.',
  );
  const late = { ...paid, isFree: false };
  expect(cancelText(late)).toContain('what you paid online, €20, is not refunded.');
  const policies = { ...paid.policies, keepsLatePayment: false };
  expect(cancelText({ ...late, policies })).toContain('has to refund');
});
