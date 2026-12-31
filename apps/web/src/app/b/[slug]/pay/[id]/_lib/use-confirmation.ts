import { useEffect, useState } from 'react';
import { paymentStateSchema, type PaymentPageState } from '@bookly/shared';
import { z } from 'zod';

const SECOND = 1000;
/** Usually it takes a moment, so ask often at first. */
const waitAfter = (elapsed: number) => (elapsed < 30 * SECOND ? 2 * SECOND : 5 * SECOND);
const GIVE_UP = 120 * SECOND;

const statusSchema = z.object({ state: paymentStateSchema });

/**
 * Once the customer has paid, asks our server until it has heard from Stripe. What the
 * browser itself knows about the payment never counts as booked.
 */
export function useConfirmation(
  path: string,
  isWaiting: boolean,
  onDecided: (state: Extract<PaymentPageState, 'booked' | 'not_booked' | 'closed'>) => void,
): { isSlow: boolean } {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!isWaiting) return;
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isDone = false;
    const ask = async () => {
      // A failed request says nothing about the payment, so just ask again.
      const state = await fetch(path)
        .then(async (response) => statusSchema.safeParse(await response.json()).data?.state)
        .catch(() => undefined);
      if (isDone) return;
      if (state === 'booked' || state === 'not_booked' || state === 'closed') {
        onDecided(state);
        return;
      }
      const elapsed = Date.now() - start;
      if (elapsed > GIVE_UP) setIsSlow(true);
      else timer = setTimeout(() => void ask(), waitAfter(elapsed));
    };
    timer = setTimeout(() => void ask(), SECOND);
    return () => {
      isDone = true;
      clearTimeout(timer);
    };
  }, [path, isWaiting, onDecided]);
  return { isSlow };
}
