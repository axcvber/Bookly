import { describe, expect, it } from 'vitest';
import { createBusinessSchema } from './businesses.js';
import { inviteMemberSchema } from './invitations.js';

const business = { name: 'Atelier Nord', timezone: 'Europe/Copenhagen', currency: 'EUR' };

describe('createBusinessSchema', () => {
  it('accepts a business and trims the name', () => {
    expect(createBusinessSchema.parse({ ...business, name: '  Atelier Nord ' })).toEqual(business);
  });

  it.each([
    ['an empty name', { name: '  ' }],
    ['an unknown time zone', { timezone: 'Europe/Atlantis' }],
    ['a fixed offset', { timezone: '+02:00' }],
    ['an unknown currency', { currency: 'XQQ' }],
    ['a lower-case currency', { currency: 'eur' }],
  ])('refuses %s', (_name, change) => {
    expect(createBusinessSchema.safeParse({ ...business, ...change }).success).toBe(false);
  });
});

describe('inviteMemberSchema', () => {
  it('stores emails in lower case', () => {
    const input = { email: 'Maren@Example.com', role: 'staff' };
    expect(inviteMemberSchema.parse(input).email).toBe('maren@example.com');
  });

  it('refuses to invite an owner', () => {
    const input = { email: 'maren@example.com', role: 'owner' };
    expect(inviteMemberSchema.safeParse(input).success).toBe(false);
  });
});
