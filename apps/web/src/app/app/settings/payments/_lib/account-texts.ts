import type { PaymentAccountResponse } from '@bookly/shared';

export interface AccountTexts {
  badge?: { label: string; variant: 'default' | 'neutral' | 'destructive' };
  text: string;
  /** Asks for something although payments work. */
  warning?: string;
  /** On the button that leads to Stripe's form */
  action?: string;
  /** Whether there is something to see in the Stripe Dashboard */
  hasDashboard: boolean;
}

const CONNECT = 'Connect with Stripe';
const CONTINUE = 'Continue at Stripe';

/** What the page says about the Stripe account of a business. */
export function accountTexts({
  status,
  needsAction,
}: Pick<PaymentAccountResponse, 'status' | 'needsAction'>): AccountTexts {
  switch (status) {
    case 'none':
      return {
        text:
          'Connect a Stripe account, so that customers can pay you when they book. The money goes ' +
          'directly to you. Stripe asks for details about your business and your bank account, ' +
          'which Bookly never sees, and takes its own fee from each payment.',
        action: CONNECT,
        hasDashboard: false,
      };
    case 'incomplete':
      return {
        badge: { label: 'Not finished', variant: 'neutral' },
        text: 'Stripe still needs some details before you can take payments.',
        action: CONTINUE,
        hasDashboard: false,
      };
    case 'in_review':
      return {
        badge: { label: 'In review', variant: 'neutral' },
        text: 'Stripe is checking your details. This can take a while, and there is nothing to do for now.',
        hasDashboard: true,
      };
    case 'ready':
      return {
        badge: { label: 'Ready', variant: 'default' },
        text: 'Your Stripe account can take payments. You find payments, payouts and fees in the Stripe Dashboard.',
        ...(needsAction && {
          warning: 'Stripe needs something from you. Until then, payments or payouts can stop.',
          action: CONTINUE,
        }),
        hasDashboard: true,
      };
    case 'refused':
      return {
        badge: { label: 'Refused', variant: 'destructive' },
        text: 'Stripe does not allow payments for this account. The Stripe Dashboard says why.',
        hasDashboard: true,
      };
    case 'closed':
      return {
        badge: { label: 'Closed', variant: 'neutral' },
        text: 'Your Stripe account was closed or disconnected. Connect a new one to take payments.',
        action: CONNECT,
        hasDashboard: false,
      };
  }
}
