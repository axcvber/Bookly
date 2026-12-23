import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** Stands in for content that is loading. It does not move: nothing loops here. */
function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn('rounded-tile bg-surface-container-highest', className)}
      {...props}
    />
  );
}

export { Skeleton };
