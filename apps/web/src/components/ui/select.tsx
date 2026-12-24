import type { ComponentProps } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { cn, focusRing } from '@/lib/cn';

/** The browser's own list: typing finds an entry, and phones show their picker. */
function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select
        data-slot="select"
        className={cn(
          'h-control-height w-full cursor-pointer appearance-none truncate rounded-tile bg-surface-container-lowest pr-12 pl-4 text-body-md text-on-surface',
          'disabled:cursor-not-allowed disabled:bg-surface-container-highest disabled:text-on-surface-variant/60',
          'aria-invalid:bg-error-container/50 aria-invalid:outline-2 aria-invalid:outline-error',
          focusRing,
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon
        className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2"
        aria-hidden
      />
    </div>
  );
}

export { Select };
