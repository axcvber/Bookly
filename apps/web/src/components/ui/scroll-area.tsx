'use client';

import type { ReactNode } from 'react';
import { ScrollArea as ScrollAreaPrimitive } from '@base-ui/react/scroll-area';
import { cn } from '@/lib/cn';

interface ScrollAreaProps {
  /** How high it may get, for example "flex-1" in a column. */
  className?: string;
  /** Space around the content, and other styles of the part that scrolls. */
  viewportClassName?: string;
  children: ReactNode;
}

/**
 * Scrolls with a thin bar on top of the content, the same in every browser. For lists that
 * handle the keyboard themselves: it cannot get the focus.
 */
function ScrollArea({ className, viewportClassName, children }: ScrollAreaProps) {
  return (
    <ScrollAreaPrimitive.Root className={cn('relative flex min-h-0 flex-col', className)}>
      <ScrollAreaPrimitive.Viewport
        tabIndex={-1}
        className={cn('min-h-0 flex-1 overscroll-contain outline-none', viewportClassName)}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.Scrollbar className="flex w-3 touch-none justify-center py-2 select-none">
        <ScrollAreaPrimitive.Thumb className="w-1.5 rounded-full bg-on-surface-variant/40 transition-colors duration-150 ease-enter hover:bg-on-surface-variant/70 data-scrolling:bg-on-surface-variant/70" />
      </ScrollAreaPrimitive.Scrollbar>
    </ScrollAreaPrimitive.Root>
  );
}

export { ScrollArea };
