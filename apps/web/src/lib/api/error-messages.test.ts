import { expect, it } from 'vitest';
import { errorMessage, GENERAL_ERROR } from './error-messages';

it('has a text for every problem with an invitation, and one for the unknown', () => {
  for (const code of ['NOT_FOUND', 'EXPIRED', 'USED', 'WRONG_EMAIL']) {
    expect(errorMessage(`INVITATION_${code}`)).not.toBe(GENERAL_ERROR);
  }
  expect(errorMessage('SOMETHING_NEW')).toBe(GENERAL_ERROR);
  expect(errorMessage(undefined)).toBe(GENERAL_ERROR);
});
