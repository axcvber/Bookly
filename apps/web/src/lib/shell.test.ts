import { signUpSchema, type BusinessResponse } from '@bookly/shared';
import { describe, expect, it } from 'vitest';
import { pickBusiness } from './business-cookie';
import { sectionsFor } from './dashboard-menu';
import { errorMessage, GENERAL_ERROR } from './error-messages';
import { fieldErrors } from './forms';
import { withNext } from './redirect';

const business = (id: string): BusinessResponse => ({
  id,
  name: id,
  slug: id,
  timezone: 'Europe/Copenhagen',
  currency: 'EUR',
  logoUrl: null,
  role: 'owner',
});

describe('pickBusiness', () => {
  const mine = [business('a'), business('b')];
  it('takes the chosen one, and the first for anything else', () => {
    expect(pickBusiness(mine, 'b')?.id).toBe('b');
    expect(pickBusiness(mine, 'someone-elses')?.id).toBe('a');
    expect(pickBusiness(mine, undefined)?.id).toBe('a');
    expect(pickBusiness([], 'a')).toBeUndefined();
  });
});

it('shows staff only the calendar and the staff page', () => {
  expect(sectionsFor('staff')).toEqual(['calendar', 'staff']);
  expect(sectionsFor('admin')).toHaveLength(6);
  expect(sectionsFor('owner')).toHaveLength(6);
});

it('has a text for every problem with an invitation, and one for the unknown', () => {
  for (const code of ['NOT_FOUND', 'EXPIRED', 'USED', 'WRONG_EMAIL']) {
    expect(errorMessage(`INVITATION_${code}`)).not.toBe(GENERAL_ERROR);
  }
  expect(errorMessage('SOMETHING_NEW')).toBe(GENERAL_ERROR);
  expect(errorMessage(undefined)).toBe(GENERAL_ERROR);
});

it('explains each wrong field once', () => {
  const { error } = signUpSchema.safeParse({ email: 'x', password: 'short' });
  if (!error) throw new Error('should be refused');
  expect(fieldErrors(error, { password: 'Longer.' })).toEqual({
    email: 'Enter an email address, such as name@example.com.',
    password: 'Longer.',
  });
});

it('keeps the address to return to', () => {
  expect(withNext('/login', '/invite/a?b=1')).toBe('/login?next=%2Finvite%2Fa%3Fb%3D1');
  expect(withNext('/login', '/app/calendar')).toBe('/login');
});
