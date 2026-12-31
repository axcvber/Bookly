import type { Overlaps } from '@bookly/shared';

/** The stable codes that clients can switch on. */
export type DomainErrorCode =
  | 'BUSINESS_NOT_FOUND'
  | 'ROLE_NOT_ALLOWED'
  | 'MEMBER_NOT_FOUND'
  | 'LAST_OWNER'
  | 'INVITATION_NOT_FOUND'
  | 'INVITATION_WRONG_EMAIL'
  | 'INVITATION_EXPIRED'
  | 'INVITATION_USED'
  | 'ALREADY_MEMBER'
  | 'SLUG_TAKEN'
  | 'IMAGE_NOT_VALID'
  | 'SERVICE_NOT_FOUND'
  | 'CATEGORY_NOT_FOUND'
  | 'CURRENCY_CHANGED'
  | 'PRICE_TOO_HIGH'
  | 'PAYMENT_NOT_VALID'
  | 'PAYMENTS_NOT_READY'
  | 'PAYMENT_NOT_FOUND'
  | 'STAFF_NOT_FOUND'
  | 'LOGIN_TAKEN'
  | 'TIME_OFF_NOT_FOUND'
  | 'TIME_OFF_DECIDED'
  | 'DATE_IN_PAST'
  | 'TIME_IN_PAST'
  | 'HAS_UPCOMING_APPOINTMENTS'
  | 'STAFF_NOT_ARCHIVED'
  | 'STAFF_HAS_APPOINTMENTS'
  | 'SLOT_TAKEN'
  | 'APPOINTMENT_NOT_FOUND'
  | 'APPOINTMENT_NOT_CHANGEABLE'
  | 'OUTSIDE_WORKING_TIME'
  | 'TIME_DOES_NOT_EXIST'
  | 'CUSTOMER_NOT_FOUND'
  | 'CUSTOMER_EMAIL_TAKEN'
  | 'CUSTOMER_HAS_APPOINTMENTS'
  | 'CUSTOMER_EMAIL_PENDING'
  | 'NOTIFICATION_NOT_FOUND'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'PRICE_CHANGED'
  | 'OVERLAPS_APPOINTMENTS'
  | 'TOO_MANY_BOOKINGS'
  | 'ONLINE_BOOKING_OFF'
  | 'SETUP_INCOMPLETE'
  | 'WEBHOOK_NOT_VALID'
  | 'COUNTRY_MISSING'
  | 'COUNTRY_FIXED'
  | 'PAYMENTS_SET_UP'
  | 'STRIPE_REFUSED'
  | 'STRIPE_NOT_AVAILABLE';

/** A rule was broken. The message is safe to show to the user. */
export class DomainError extends Error {
  override name = 'DomainError';

  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** With the appointments, so that people can decide. Never log it: it has names. */
export class OverlapsError extends DomainError {
  constructor(readonly overlaps: Overlaps) {
    super('OVERLAPS_APPOINTMENTS', 'Existing appointments would be outside the working time.');
  }
}
