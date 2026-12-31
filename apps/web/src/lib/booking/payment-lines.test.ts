import { expect, it } from 'vitest';
import { paymentLines } from './payment-lines';

const lines = (onlineMinor: number) =>
  paymentLines({ priceMinor: 8500, onlineMinor, currency: 'EUR' }, 'Pay now').map(
    ({ label, amount }) => `${label}: ${amount}`,
  );

it('splits a price into now and later, without a rest of nothing', () => {
  expect(lines(0)).toEqual([]);
  expect(lines(2050)).toEqual(['Pay now: €20.50', 'At your appointment: €64.50']);
  expect(lines(8500)).toEqual(['Pay now: €85']);
});
