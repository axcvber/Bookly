import { useEffect, useEffectEvent } from 'react';
import { listen } from './listen';
import { loadLivePass } from './live-pass';

/**
 * Calls `onChange` when someone changed the calendar of this business. Without a
 * connection nothing happens: the page still loads again when someone returns to it.
 */
export function useLiveCalendar(businessId: string, onChange: () => void): void {
  const change = useEffectEvent(onChange);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = listen(
      () => loadLivePass(businessId),
      () => {
        // Several changes in a row are one. The delay differs, so that not every
        // screen of the business loads at the same moment.
        timer ??= setTimeout(
          () => {
            timer = undefined;
            // A hidden page loads again anyway when someone returns to it.
            if (document.visibilityState === 'visible') change();
          },
          200 + Math.random() * 600,
        );
      },
    );
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [businessId]);
}
