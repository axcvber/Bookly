import type { ApiError } from '@/lib/api/client';

const messages: Record<string, string> = {
  // Supabase Auth
  invalid_credentials: 'The email address or password is not right.',
  email_not_confirmed: 'Confirm your email address first. We sent you a link when you signed up.',
  otp_expired: 'This link does not work any more. It was already used or is too old.',
  over_email_send_rate_limit: 'We just sent you an email. Wait a minute before asking again.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  weak_password: 'This password is too easy to guess. Choose another one.',
  // Our API
  INVITATION_NOT_FOUND:
    'This invitation does not exist or was replaced by a newer one. Ask for a new link.',
  INVITATION_EXPIRED: 'This invitation has expired. Ask for a new link.',
  INVITATION_USED: 'This invitation was already used.',
  INVITATION_WRONG_EMAIL: 'This invitation was sent to another email address.',
  ALREADY_MEMBER: 'You already belong to this business.',
  LAST_OWNER: 'A business needs an owner. Make someone else an owner first.',
  MEMBER_NOT_FOUND: 'This person is no longer on the team.',
  ROLE_NOT_ALLOWED: 'Your role does not allow this. It may have changed just now.',
  IMAGE_NOT_VALID: 'This image cannot be used. Try a PNG or JPEG.',
  TOO_LARGE: 'This image is too large. Try a smaller one.',
  SERVICE_NOT_FOUND: 'This service does not exist any more.',
  CATEGORY_NOT_FOUND: 'This category does not exist any more. Someone may have deleted it.',
  STAFF_NOT_FOUND: 'This staff member does not exist any more.',
  LOGIN_TAKEN: 'This login already belongs to another staff member. Choose another one.',
  TIME_OFF_NOT_FOUND: 'This entry does not exist any more.',
  TIME_OFF_DECIDED: 'This request was already decided.',
  DATE_IN_PAST: 'This date is already over. Choose today or a later one.',
  TIME_IN_PAST: 'This time is already over. Choose a later one.',
  STAFF_NOT_ARCHIVED: 'Someone restored this person. Archive them again before deleting them.',
  STAFF_HAS_APPOINTMENTS: 'This person has appointments now, so they can only stay archived.',
  HAS_UPCOMING_APPOINTMENTS:
    'You have upcoming appointments, so the time zone cannot change. Their times would be wrong.',
  CURRENCY_CHANGED:
    'The currency of the business has changed. Close this form, open it again and check the price.',
  PAYMENT_NOT_VALID:
    'Customers cannot pay this online any more. Under Services, check the price and the deposit.',
  PAYMENTS_NOT_READY:
    'Customers cannot pay you online yet. An owner has to finish the Stripe setup in the settings.',
  SLOT_TAKEN: 'This time was just taken. Choose another one.',
  APPOINTMENT_NOT_FOUND: 'This appointment does not exist any more.',
  APPOINTMENT_NOT_CHANGEABLE:
    'This is no longer possible. Look at what the page says now, or contact the business.',
  OUTSIDE_WORKING_TIME: 'This is outside the working time.',
  TIME_DOES_NOT_EXIST: 'The clocks go forward on this day and skip this time. Choose another one.',
  CUSTOMER_NOT_FOUND: 'This customer does not exist any more. Enter the details again.',
  CUSTOMER_EMAIL_TAKEN: 'Another customer has this email address.',
  CUSTOMER_HAS_APPOINTMENTS: 'This customer has an upcoming appointment. Cancel it first.',
  CUSTOMER_EMAIL_PENDING:
    'The email about the cancellation is still on its way. Try again in a few minutes.',
  NOTIFICATION_NOT_FOUND: 'This email does not exist any more.',
  TOO_MANY_BOOKINGS:
    'There are already several open bookings with this email address. Contact the business to book more.',
  ONLINE_BOOKING_OFF: 'This business does not take online bookings right now.',
  SETUP_INCOMPLETE:
    'Nobody could book anything yet. Add a service, and someone with working hours who offers it.',
  COUNTRY_MISSING: 'Choose the country of your business in the general settings first.',
  COUNTRY_FIXED:
    'Your Stripe account belongs to this country. To change it, disconnect the account under Payments first.',
  PAYMENTS_SET_UP: 'There is nothing left to do. Stripe has everything it needs.',
  STRIPE_REFUSED:
    'Stripe cannot open an account for this business. It may not support card payments in your country.',
  STRIPE_NOT_AVAILABLE: 'Stripe does not answer right now. Try again in a few minutes.',
  PRICE_CHANGED: 'The price has changed. Look at the new one and book again.',
  BUSY: 'There is a lot going on right now. Nothing was saved. Try again in a moment.',
  BUSINESS_NOT_FOUND: 'You no longer belong to this business.',
};

export const GENERAL_ERROR = 'Something went wrong on our side. Try again in a moment.';

/** The only place that turns error codes into text for people. */
export function errorMessage(
  code: string | undefined,
  /** Where a code means something else than usual. */
  special: Record<string, string> = {},
): string {
  return (code && (special[code] ?? messages[code])) || GENERAL_ERROR;
}

/** The same for an error of our API, which also knows how long to wait. */
export function apiErrorMessage(
  { code, details }: Pick<ApiError, 'code' | 'details'>,
  special?: Record<string, string>,
): string {
  if (code !== 'RATE_LIMITED') return errorMessage(code, special);
  return `Too many attempts. Try again in ${waitText(details.retryAfterSec ?? 60)}.`;
}

/** Never less than it takes: 61 seconds are 2 minutes. */
function waitText(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes < 60) return minutes === 1 ? 'a minute' : `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? 'an hour' : `${hours} hours`;
}
