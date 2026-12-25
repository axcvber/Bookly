import { expect, it } from 'vitest';
import { safeRedirect, withNext } from './redirect';

const web = 'https://bookly.example';

it.each([
  ['/app/calendar', '/app/calendar'],
  ['/invite/abc?x=1#top', '/invite/abc?x=1#top'],
  [null, '/app/calendar'],
  ['', '/app/calendar'],
  ['/', '/app/calendar'],
  [`${web}/onboarding?x=1`, '/onboarding?x=1'],
])('sends %s to %s', (next, path) => {
  expect(safeRedirect(next, web).toString()).toBe(`${web}${path}`);
});

it.each([
  'https://evil.com',
  '//evil.com',
  '/\\evil.com',
  '/\t/evil.com',
  '\\\\evil.com',
  'javascript:alert(1)',
  'evil.com',
  '@evil.com',
  `${web}.evil.com`,
])('does not leave our site for %s', (next) => {
  expect(safeRedirect(next, web).toString()).toBe(`${web}/app/calendar`);
});

it('keeps the address to return to', () => {
  expect(withNext('/login', '/invite/a?b=1')).toBe('/login?next=%2Finvite%2Fa%3Fb%3D1');
  expect(withNext('/login', '/app/calendar')).toBe('/login');
});
