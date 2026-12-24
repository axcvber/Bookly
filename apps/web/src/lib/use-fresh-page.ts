'use client';

import { useEffect } from 'react';

/**
 * Opens a page as if the address was typed in. Next.js keeps earlier pages in
 * memory and brings them back as they were, which is wrong once the business
 * changed: they belong to the old one, or still say that there is none.
 */
export function useFreshPage(path: string | undefined): void {
  useEffect(() => {
    if (path) window.location.assign(path);
  }, [path]);
}
