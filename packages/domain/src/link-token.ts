import { createHash, createHmac } from 'node:crypto';

// What the links in emails contain. They are calculated and not random, so that every
// email can have the same link although it is never stored. Do not log them.

const make = (secret: string, what: string): string =>
  createHmac('sha256', secret).update(what).digest('base64url');

/** For the customer of an appointment. */
export const manageToken = (secret: string, appointmentId: string): string =>
  make(secret, `manage:${appointmentId}`);

/** For someone who is invited to a team. */
export const invitationToken = (secret: string, invitationId: string): string =>
  make(secret, `invitation:${invitationId}`);

/** What the database stores, to find what a link is for. */
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
