import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Appearance, Stripe, StripeElements } from '@stripe/stripe-js';
// Without side effects: the script is loaded only when it is needed.
import { loadStripe } from '@stripe/stripe-js/pure';

interface CardFormOptions {
  publishableKey: string;
  /** Of the business, which gets the money */
  accountId: string;
  clientSecret: string;
}

/** Without an error when the fields themselves already say what is wrong. */
export type PayResult = { isPaid: true } | { isPaid: false; error?: string };

const FAILED = 'The payment did not work. Try again, or use another card.';

/** Puts Stripe's card fields into the container. Card data never reaches our own code. */
export function useCardForm(
  container: RefObject<HTMLElement | null>,
  { publishableKey, accountId, clientSecret }: CardFormOptions,
) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const form = useRef<{ stripe: Stripe; elements: StripeElements }>(null);

  useEffect(() => {
    let isGone = false;
    let remove: (() => void) | undefined;
    const start = async () => {
      const stripe = await loadStripe(publishableKey, {
        stripeAccount: accountId,
        locale: 'en-GB',
      });
      if (isGone || !container.current) return;
      if (!stripe) throw new Error('Stripe.js only works in a browser');
      const elements = stripe.elements({
        clientSecret,
        appearance: appearanceOf(container.current),
        // The page has its own placeholder. The one of Stripe is higher than its fields.
        loader: 'never',
      });
      const card = elements.create('payment', {
        layout: 'tabs',
        // They need our address registered for each business first.
        wallets: { applePay: 'never', googlePay: 'never', link: 'never' },
      });
      card.on('ready', () => setStatus('ready'));
      card.on('loaderror', () => setStatus('failed'));
      card.mount(container.current);
      form.current = { stripe, elements };
      remove = () => card.destroy();
    };
    start().catch(() => {
      if (!isGone) setStatus('failed');
    });
    return () => {
      isGone = true;
      form.current = null;
      remove?.();
    };
  }, [container, publishableKey, accountId, clientSecret]);

  const pay = useCallback(async (): Promise<PayResult> => {
    if (!form.current) return { isPaid: false, error: FAILED };
    const { stripe, elements } = form.current;
    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      // Only for banks that cannot ask within this page.
      confirmParams: { return_url: window.location.href },
      redirect: 'if_required',
    });
    const status = paymentIntent?.status ?? error?.payment_intent?.status;
    if (status === 'succeeded' || status === 'processing') return { isPaid: true };
    if (error?.type === 'validation_error') return { isPaid: false };
    // Stripe writes these for the customer, for example that the card was declined.
    return { isPaid: false, error: (error?.type === 'card_error' && error.message) || FAILED };
  }, []);

  return { status, pay };
}

/** The fields are on a page of Stripe, so they cannot use our styles or our font. */
function appearanceOf(element: HTMLElement): Appearance {
  const style = getComputedStyle(element);
  const token = (name: string) => style.getPropertyValue(name).trim();
  const label = { fontSize: '14px', fontWeight: '500', color: token('--color-on-surface') };
  return {
    theme: 'flat',
    variables: {
      fontFamily: 'system-ui, sans-serif',
      fontSizeBase: '16px',
      colorPrimary: token('--color-primary-strong'),
      colorBackground: token('--color-surface-container'),
      colorText: token('--color-on-surface'),
      colorTextSecondary: token('--color-on-surface-variant'),
      colorTextPlaceholder: token('--color-on-surface-variant'),
      colorDanger: token('--color-error'),
      borderRadius: token('--radius-tile'),
      gridRowSpacing: '16px',
      gridColumnSpacing: '16px',
    },
    rules: {
      '.Input': { padding: '16px', border: 'none', boxShadow: 'none' },
      '.Input:focus': { boxShadow: `0 0 0 2px ${token('--color-primary-strong')}` },
      '.Label': { ...label, marginBottom: '8px' },
    },
  };
}
