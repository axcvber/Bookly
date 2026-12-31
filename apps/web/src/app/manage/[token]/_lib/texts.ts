import { dateIn, latePaymentText, type ManageResponse } from '@bookly/shared';
import { formatDay, formatPrice, formatTime } from '@/lib/format';

const LOCALE = 'en-GB';

type Place = Pick<ManageResponse['business'], 'timezone' | 'today'>;

/** Such as "Mon 28 December, 09:00", where the business is */
export function describeMoment(moment: string, { timezone, today }: Place): string {
  const date = new Date(moment);
  const day = formatDay(dateIn(timezone, date), today, LOCALE);
  return `${day}, ${formatTime(date, timezone, LOCALE)}`;
}

/** The day and the time from start to end */
export function describeTime(appointment: { startsAt: string; endsAt: string; business: Place }): {
  day: string;
  time: string;
} {
  const { startsAt, endsAt, business } = appointment;
  const { timezone, today } = business;
  const clock = (moment: string) => formatTime(new Date(moment), timezone, LOCALE);
  return {
    day: formatDay(dateIn(timezone, new Date(startsAt)), today, LOCALE),
    time: `${clock(startsAt)}–${clock(endsAt)}`,
  };
}

/** What the customer can still change, and until when. */
export function changesText(appointment: ManageResponse): string {
  const { isFree, canMove, freeUntil, policies, paidMinor, business } = appointment;
  const until = describeMoment(freeUntil, business);
  if (!isFree) {
    return `Free cancellation ended on ${until}. You can still cancel until it starts. To move your appointment, please contact us.`;
  }
  const cancel = policies.freeCancellationMin
    ? `Free cancellation until ${until}.`
    : 'Free cancellation until your appointment starts.';
  const move = canMove
    ? 'You can move your appointment until then.'
    : 'To move your appointment, please contact us.';
  return [cancel, move, paidMinor > 0 && latePaymentText(policies)].filter(Boolean).join(' ');
}

/** What it means to cancel now. */
export function cancelText(appointment: ManageResponse): string {
  const { isFree, freeUntil, policies, paidMinor, currency, business } = appointment;
  if (paidMinor > 0) {
    const paid = `what you paid online, ${formatPrice(paidMinor, currency, LOCALE)},`;
    return isFree || !policies.keepsLatePayment
      ? `${business.name} has to refund ${paid} to you. You cannot undo this.`
      : `Free cancellation ended on ${describeMoment(freeUntil, business)}, so ${paid} is not refunded. You cannot undo this.`;
  }
  const cost = isFree
    ? 'Cancelling is free.'
    : `Free cancellation ended on ${describeMoment(freeUntil, business)}, so the business may ask you to pay.`;
  return `${cost} You cannot undo this.`;
}
