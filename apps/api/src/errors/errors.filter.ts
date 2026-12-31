import { isBusy } from '@bookly/db';
import { DomainError, OverlapsError, type DomainErrorCode } from '@bookly/domain';
import type { ErrorResponse } from '@bookly/shared';
import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { RateLimitedError } from '../limits/errors.js';

/** The only place that turns domain errors into HTTP. */
export const domainErrorStatus: Record<DomainErrorCode, HttpStatus> = {
  BUSINESS_NOT_FOUND: HttpStatus.NOT_FOUND,
  ROLE_NOT_ALLOWED: HttpStatus.FORBIDDEN,
  MEMBER_NOT_FOUND: HttpStatus.NOT_FOUND,
  LAST_OWNER: HttpStatus.CONFLICT,
  INVITATION_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVITATION_WRONG_EMAIL: HttpStatus.FORBIDDEN,
  INVITATION_EXPIRED: HttpStatus.GONE,
  INVITATION_USED: HttpStatus.CONFLICT,
  ALREADY_MEMBER: HttpStatus.CONFLICT,
  SLUG_TAKEN: HttpStatus.CONFLICT,
  IMAGE_NOT_VALID: HttpStatus.UNPROCESSABLE_ENTITY,
  SERVICE_NOT_FOUND: HttpStatus.NOT_FOUND,
  CATEGORY_NOT_FOUND: HttpStatus.NOT_FOUND,
  CURRENCY_CHANGED: HttpStatus.CONFLICT,
  PRICE_TOO_HIGH: HttpStatus.UNPROCESSABLE_ENTITY,
  PAYMENT_NOT_VALID: HttpStatus.UNPROCESSABLE_ENTITY,
  PAYMENTS_NOT_READY: HttpStatus.CONFLICT,
  PAYMENT_NOT_FOUND: HttpStatus.NOT_FOUND,
  STAFF_NOT_FOUND: HttpStatus.NOT_FOUND,
  LOGIN_TAKEN: HttpStatus.CONFLICT,
  TIME_OFF_NOT_FOUND: HttpStatus.NOT_FOUND,
  TIME_OFF_DECIDED: HttpStatus.CONFLICT,
  DATE_IN_PAST: HttpStatus.UNPROCESSABLE_ENTITY,
  TIME_IN_PAST: HttpStatus.UNPROCESSABLE_ENTITY,
  HAS_UPCOMING_APPOINTMENTS: HttpStatus.CONFLICT,
  STAFF_NOT_ARCHIVED: HttpStatus.CONFLICT,
  STAFF_HAS_APPOINTMENTS: HttpStatus.CONFLICT,
  SLOT_TAKEN: HttpStatus.CONFLICT,
  APPOINTMENT_NOT_FOUND: HttpStatus.NOT_FOUND,
  APPOINTMENT_NOT_CHANGEABLE: HttpStatus.CONFLICT,
  OUTSIDE_WORKING_TIME: HttpStatus.CONFLICT,
  TIME_DOES_NOT_EXIST: HttpStatus.UNPROCESSABLE_ENTITY,
  CUSTOMER_NOT_FOUND: HttpStatus.NOT_FOUND,
  CUSTOMER_EMAIL_TAKEN: HttpStatus.CONFLICT,
  CUSTOMER_HAS_APPOINTMENTS: HttpStatus.CONFLICT,
  CUSTOMER_EMAIL_PENDING: HttpStatus.CONFLICT,
  NOTIFICATION_NOT_FOUND: HttpStatus.NOT_FOUND,
  IDEMPOTENCY_KEY_REUSED: HttpStatus.CONFLICT,
  PRICE_CHANGED: HttpStatus.CONFLICT,
  OVERLAPS_APPOINTMENTS: HttpStatus.CONFLICT,
  TOO_MANY_BOOKINGS: HttpStatus.CONFLICT,
  ONLINE_BOOKING_OFF: HttpStatus.CONFLICT,
  SETUP_INCOMPLETE: HttpStatus.CONFLICT,
  WEBHOOK_NOT_VALID: HttpStatus.BAD_REQUEST,
  COUNTRY_MISSING: HttpStatus.CONFLICT,
  COUNTRY_FIXED: HttpStatus.CONFLICT,
  PAYMENTS_SET_UP: HttpStatus.CONFLICT,
  STRIPE_REFUSED: HttpStatus.UNPROCESSABLE_ENTITY,
  STRIPE_NOT_AVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
};

const busy = { code: 'BUSY', message: 'Too many requests right now. Try again in a moment.' };

const httpErrors: Partial<Record<number, ErrorResponse>> = {
  400: { code: 'INVALID_INPUT', message: 'The request is not valid.' },
  401: { code: 'NOT_SIGNED_IN', message: 'Sign in to continue.' },
  404: { code: 'NOT_FOUND', message: 'This does not exist.' },
  413: { code: 'TOO_LARGE', message: 'The request is too large.' },
};

/** Raised by InputValidationPipe, with one line per wrong field. */
export class InvalidInputError extends Error {
  constructor(readonly issues: string[]) {
    super('Invalid input');
  }
}

@Catch()
export class ErrorsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorsFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const { status, body } = this.describe(error);
    const response = host.switchToHttp().getResponse<Response>();
    if (body.retryAfterSec) response.setHeader('retry-after', body.retryAfterSec);
    response.status(status).json(body);
  }

  private describe(error: unknown): { status: number; body: ErrorResponse } {
    if (error instanceof DomainError) {
      const { code, message } = error;
      const overlaps = error instanceof OverlapsError && { overlaps: error.overlaps };
      return { status: domainErrorStatus[code], body: { code, message, ...overlaps } };
    }
    if (error instanceof RateLimitedError) {
      const body = { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' };
      return { status: 429, body: { ...body, retryAfterSec: error.retryAfterSec } };
    }
    if (error instanceof InvalidInputError) {
      const body = { code: 'INVALID_INPUT', message: 'The request is not valid.' };
      return { status: 400, body: { ...body, issues: error.issues } };
    }

    if (isBusy(error)) {
      // Often means that the server or the number of connections is too small.
      this.logger.warn('No free database connection in time');
      return { status: 503, body: busy };
    }

    // Express reports broken JSON as an error with a status. Its message quotes
    // the request, so only our own text is sent.
    const status = error instanceof HttpException ? error.getStatus() : statusOf(error);
    const known = httpErrors[status];
    if (known) return { status, body: known };
    if (status < 500) {
      return { status, body: { code: 'REQUEST_REFUSED', message: 'The request was refused.' } };
    }

    this.log(error);
    const body = { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' };
    return { status: 500, body };
  }

  /** Without the message: a database error can quote customer data. */
  private log(error: unknown): void {
    if (!(error instanceof Error)) return this.logger.error('A value that is not an Error');
    const code = 'code' in error && typeof error.code === 'string' ? ` ${error.code}` : '';
    const frames = error.stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? [];
    this.logger.error(`${error.name}${code}`, frames.join('\n'));
  }
}

function statusOf(error: unknown): number {
  if (error instanceof Error && 'status' in error && typeof error.status === 'number') {
    if (error.status >= 400 && error.status < 500) return error.status;
  }
  return 500;
}
