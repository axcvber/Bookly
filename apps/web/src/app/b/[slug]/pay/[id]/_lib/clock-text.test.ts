import { expect, it } from 'vitest';
import { clockText } from './clock-text';

it.each([
  [600, '10:00'],
  [572, '9:32'],
  [61, '1:01'],
  [5, '0:05'],
  [0, '0:00'],
])('writes %i seconds as %s', (seconds, expected) => {
  expect(clockText(seconds)).toBe(expected);
});
