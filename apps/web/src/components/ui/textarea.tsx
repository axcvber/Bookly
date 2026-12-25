import type { ComponentProps } from 'react';
import { controlClass } from '@/components/ui/control';
import { cn } from '@/lib/cn';

/** Grows with its text where the browser can do that. */
function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      rows={3}
      className={cn(
        controlClass,
        'field-sizing-content max-h-60 min-h-24 resize-none py-3.5',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
