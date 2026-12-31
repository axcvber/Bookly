import type { Policies } from './api/policies.js';

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;

/** 90 → 90 minutes, 1440 → 24 hours, 2880 → 2 days */
export function writeLength(minutes: number): string {
  if (minutes % 60) return plural(minutes, 'minute');
  // "24 hours" is clearer than "1 day", which could mean until midnight.
  if (minutes % 1440 || minutes < 2880) return plural(minutes / 60, 'hour');
  return plural(minutes / 1440, 'day');
}

/** What customers read before they pay online. */
export function latePaymentText({
  freeCancellationMin,
  keepsLatePayment,
}: Pick<Policies, 'freeCancellationMin' | 'keepsLatePayment'>): string {
  const isKept = keepsLatePayment && freeCancellationMin > 0;
  return isKept
    ? 'If you cancel later, what you paid online is not refunded.'
    : 'If you cancel, what you paid online is refunded.';
}

/** What customers read before they book. */
export function cancellationText({
  freeCancellationMin,
  customersCanReschedule,
}: Pick<Policies, 'freeCancellationMin' | 'customersCanReschedule'>): string {
  const cancel = freeCancellationMin
    ? `Free cancellation up to ${writeLength(freeCancellationMin)} before.`
    : 'Free cancellation until your appointment starts.';
  const move = customersCanReschedule
    ? 'You can move your appointment until then.'
    : 'To move your appointment, please contact us.';
  return `${cancel} ${move}`;
}
