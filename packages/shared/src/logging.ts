import { z } from 'zod';

/** Follows one request through the logs of the web app and the API. */
export const REQUEST_ID_HEADER = 'x-request-id';

/** Strict, because it comes from outside and ends up in the logs. */
export const requestIdSchema = z.uuid();

/**
 * Masked by the loggers wherever they appear. Only a safety net: code must not
 * log customer data in the first place.
 */
export const REDACTED_FIELDS = [
  'email',
  'phone',
  'name',
  'customer',
  'password',
  'token',
  'authorization',
  'cookie',
  'apikey',
  'url',
];
