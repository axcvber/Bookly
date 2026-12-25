import type { ComponentProps } from 'react';
import { cn, focusRing } from '@/lib/cn';

/** Grows with its text where the browser can do that. */
function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      rows={3}
      className={cn(
        'field-sizing-content max-h-60 min-h-24 w-full min-w-0 resize-none rounded-tile bg-surface-container-lowest px-4 py-3.5 text-body-md text-on-surface',
        'transition-colors duration-150 ease-enter placeholder:text-on-surface-variant',
        'disabled:cursor-not-allowed disabled:bg-surface-container-highest disabled:text-on-surface-variant/60',
        'aria-invalid:bg-error-container/50 aria-invalid:outline-2 aria-invalid:outline-error',
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
