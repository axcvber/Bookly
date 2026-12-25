import { signUpSchema } from '@bookly/shared';
import { expect, it } from 'vitest';
import { fieldErrors } from './form-state';

it('explains each wrong field once', () => {
  const { error } = signUpSchema.safeParse({ email: 'x', password: 'short' });
  if (!error) throw new Error('should be refused');
  expect(fieldErrors(error, { password: 'Longer.' })).toEqual({
    email: 'Enter an email address, such as name@example.com.',
    password: 'Longer.',
  });
});
