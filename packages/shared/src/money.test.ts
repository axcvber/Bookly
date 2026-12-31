import { expect, it } from 'vitest';
import {
  currencyDigits,
  dueOnline,
  MAX_PRICE_MINOR,
  parsePrice,
  paymentProblem,
  priceText,
} from './money.js';

it.each([
  ['EUR', 2],
  ['JPY', 0],
  ['KWD', 3],
  ['CLF', 4],
  // Node and browsers say 0.
  ['HUF', 2],
])('knows the decimals of %s', (currency, digits) => {
  expect(currencyDigits(currency)).toBe(digits);
});

it.each([
  ['85', 'EUR', 8500],
  [' 85.5 ', 'EUR', 8550],
  ['85,50', 'EUR', 8550],
  // Would be 114.99999999999999 with floating point numbers.
  ['1.15', 'EUR', 115],
  ['0', 'EUR', 0],
  ['850', 'JPY', 850],
  ['1.234', 'KWD', 1234],
  ['1.2345', 'CLF', 12345],
  ['12000', 'HUF', 1200000],
  ['10000000', 'EUR', MAX_PRICE_MINOR],
])('reads "%s" %s as %i', (text, currency, minor) => {
  expect(parsePrice(text, currency)).toBe(minor);
});

it.each([
  ['', 'EUR'],
  ['free', 'EUR'],
  ['-5', 'EUR'],
  ['1e3', 'EUR'],
  ['€85', 'EUR'],
  ['1.200', 'EUR'],
  ['1.234,50', 'EUR'],
  ['1,234.50', 'EUR'],
  ['1 200', 'EUR'],
  ['85.', 'EUR'],
  ['850.5', 'JPY'],
  ['10000000.01', 'EUR'],
  ['9'.repeat(400), 'EUR'],
])('refuses "%s" %s', (text, currency) => {
  expect(parsePrice(text, currency)).toBeUndefined();
});

it.each([
  [8500, 'EUR', '85'],
  [8550, 'EUR', '85.50'],
  [5, 'EUR', '0.05'],
  [0, 'EUR', '0'],
  [850, 'JPY', '850'],
  [12500, 'KWD', '12.500'],
])('writes %i %s as "%s", which reads back the same', (minor, currency, text) => {
  expect(priceText(minor, currency)).toBe(text);
  expect(parsePrice(text, currency)).toBe(minor);
});

it.each([
  ['none', null, 0, undefined],
  ['full', null, 8500, undefined],
  ['deposit', 2000, 2000, undefined],
  ['deposit', 50, 50, undefined],
  ['deposit', 49, 49, 'too_low'],
  ['deposit', null, 0, 'too_low'],
  ['deposit', 8499, 8499, undefined],
  ['deposit', 8500, 8500, 'not_below_price'],
] as const)('knows what is due online: %s %s', (paymentMode, depositMinor, due, problem) => {
  const service = { priceMinor: 8500, paymentMode, depositMinor };
  expect(dueOnline(service)).toBe(due);
  expect(paymentProblem(service, 'EUR')).toBe(problem);
});

it('takes no online payments where Stripe counts differently or says no minimum', () => {
  // Stripe wants two decimals for ISK and UGX, none for MGA, and others are not on its list.
  for (const currency of ['ISK', 'UGX', 'MGA', 'KWD', 'CLF']) {
    const service = { priceMinor: 850_000, paymentMode: 'full', depositMinor: null } as const;
    expect(paymentProblem(service, currency)).toBe('currency');
    expect(paymentProblem({ ...service, paymentMode: 'none' }, currency)).toBeUndefined();
  }
});
