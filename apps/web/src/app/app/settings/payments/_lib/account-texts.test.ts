import { paymentAccountResponseSchema } from '@bookly/shared';
import { expect, it } from 'vitest';
import { accountTexts } from './account-texts';

it('leads to Stripe exactly when there is something to do', () => {
  const actions = paymentAccountResponseSchema.shape.status.options.map((status) => [
    status,
    accountTexts({ status, needsAction: false }).action,
  ]);
  expect(Object.fromEntries(actions)).toEqual({
    none: 'Connect with Stripe',
    incomplete: 'Continue at Stripe',
    in_review: undefined,
    ready: undefined,
    refused: undefined,
    closed: 'Connect with Stripe',
  });
});

it('warns when payments work, but Stripe needs something', () => {
  expect(accountTexts({ status: 'ready', needsAction: false }).warning).toBeUndefined();
  expect(accountTexts({ status: 'ready', needsAction: true })).toMatchObject({
    badge: { label: 'Ready' },
    warning: expect.stringContaining('Stripe needs something') as string,
    action: 'Continue at Stripe',
  });
});
