import type { ComponentProps } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { controlClass } from '@/components/ui/control';
import { cn } from '@/lib/cn';

/** The browser's own list: typing finds an entry, and phones show their picker. */
function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select
        data-slot="select"
        className={cn(
          controlClass,
          'h-control-height cursor-pointer appearance-none truncate pr-12',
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
