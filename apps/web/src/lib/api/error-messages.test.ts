import { expect, it } from 'vitest';
import { apiErrorMessage, errorMessage, GENERAL_ERROR } from './error-messages';

it('has a text for every problem with an invitation, and one for the unknown', () => {
  for (const code of ['NOT_FOUND', 'EXPIRED', 'USED', 'WRONG_EMAIL']) {
    expect(errorMessage(`INVITATION_${code}`)).not.toBe(GENERAL_ERROR);
  }
  expect(errorMessage('SOMETHING_NEW')).toBe(GENERAL_ERROR);
  expect(errorMessage(undefined)).toBe(GENERAL_ERROR);
});

it.each([
  [undefined, 'a minute'],
  [1, 'a minute'],
  [61, '2 minutes'],
  [3540, '59 minutes'],
  [3600, 'an hour'],
  [3601, '2 hours'],
  [86_400, '24 hours'],
])('says how long to wait: %s seconds', (retryAfterSec, text) => {
  const message = apiErrorMessage({ code: 'RATE_LIMITED', details: { retryAfterSec } });
  expect(message).toBe(`Too many attempts. Try again in ${text}.`);
});
