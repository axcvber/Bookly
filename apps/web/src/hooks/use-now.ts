import { useEffect, useState } from 'react';

/**
 * The time in milliseconds, which moves on by itself. It starts with the one of the
 * server, so that both write the same page and a wrong clock here does not matter.
 */
export function useNow(serverNow: number): number {
  const [state, setState] = useState({ serverNow, now: serverNow });
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(
      () => setState({ serverNow, now: serverNow + performance.now() - start }),
      15_000,
    );
    return () => clearInterval(timer);
  }, [serverNow]);
  // After the page was loaded again, the old one no longer counts.
  return state.serverNow === serverNow ? state.now : serverNow;
}
