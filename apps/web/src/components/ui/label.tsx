import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn('flex items-center gap-2 text-label-md text-on-surface', className)}
      {...props}
    />
  );
}

export { Label };
