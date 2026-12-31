import { expect, it } from 'vitest';
import { cancellationText, latePaymentText, writeLength } from './policy-text.js';

it.each([
  [30, '30 minutes'],
  [60, '1 hour'],
  [90, '90 minutes'],
  [1440, '24 hours'],
  [2160, '36 hours'],
  [2880, '2 days'],
  [10_080, '7 days'],
])('writes %i minutes as %s', (minutes, expected) => {
  expect(writeLength(minutes)).toBe(expected);
});

it.each([
  [
    1440,
    true,
    'Free cancellation up to 24 hours before. You can move your appointment until then.',
  ],
  [
    2880,
    false,
    'Free cancellation up to 2 days before. To move your appointment, please contact us.',
  ],
  [
    0,
    true,
    'Free cancellation until your appointment starts. You can move your appointment until then.',
  ],
])(
  'tells customers about %i minutes and moving %s',
  (freeCancellationMin, customersCanReschedule, expected) => {
    expect(cancellationText({ freeCancellationMin, customersCanReschedule })).toBe(expected);
  },
);

it.each([
  [1440, true, 'If you cancel later, what you paid online is not refunded.'],
  [1440, false, 'If you cancel, what you paid online is refunded.'],
  // Then no cancellation is late.
  [0, true, 'If you cancel, what you paid online is refunded.'],
])('says what happens to a payment: %i, %s', (freeCancellationMin, keepsLatePayment, expected) => {
  expect(latePaymentText({ freeCancellationMin, keepsLatePayment })).toBe(expected);
});
