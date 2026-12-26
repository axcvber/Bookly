import { expect, it } from 'vitest';
import { visitorAddress } from './visitor-address';

it.each([
  ['203.0.113.7', '203.0.113.7'],
  // The visitor sent the first ones, our proxy added the last one.
  ['1.2.3.4, 10.0.0.1, 203.0.113.7', '203.0.113.7'],
  ['2001:db8::1', '2001:db8::1'],
  ['', undefined],
  ['1.2.3.4, ', undefined],
])('believes only what our proxy added: %s', (value, address) => {
  expect(visitorAddress(new Headers({ 'x-forwarded-for': value }))).toBe(address);
});

it('knows nothing without a proxy', () => {
  expect(visitorAddress(new Headers())).toBeUndefined();
});
