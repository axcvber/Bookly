import { dateIn, type ManageResponse } from '@bookly/shared';
import { formatDay, formatTime } from '@/lib/format';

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
  const { isFree, canMove, freeUntil, policies, business } = appointment;
  const until = describeMoment(freeUntil, business);
  if (!isFree) {
    return `Free cancellation ended on ${until}. You can still cancel until it starts. To move your appointment, please contact us.`;
  }
  const cancel = policies.freeCancellationMin
    ? `Free cancellation until ${until}.`
    : 'Free cancellation until your appointment starts.';
  return `${cancel} ${canMove ? 'You can move your appointment until then.' : 'To move your appointment, please contact us.'}`;
}

/** What it means to cancel now. */
export function cancelText({ isFree, freeUntil, business }: ManageResponse): string {
  const cost = isFree
    ? 'Cancelling is free.'
    : `Free cancellation ended on ${describeMoment(freeUntil, business)}, so the business may ask you to pay.`;
  return `${cost} You cannot undo this.`;
}
