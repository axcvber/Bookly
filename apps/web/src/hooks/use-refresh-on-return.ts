import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

/** Loads the page again when someone comes back to it, from another tab or page. */
export function useRefreshOnReturn(): void {
  const router = useRouter();
  const wasShown = useRef(false);
  useEffect(() => {
    // Next.js keeps earlier pages in memory. It runs this again when one is shown.
    if (wasShown.current) router.refresh();
    wasShown.current = true;
    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [router]);
}
