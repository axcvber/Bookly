import { createHash, createHmac } from 'node:crypto';

/**
 * What the link in a customer's emails contains. It is calculated and not random, so
 * that every email can have the same link although it is never stored. Do not log it.
 */
export const manageToken = (secret: string, appointmentId: string): string =>
  createHmac('sha256', secret).update(`manage:${appointmentId}`).digest('base64url');

/** What the database stores, to find the appointment of a link. */
export const hashManageToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
