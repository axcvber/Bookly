import type { ComponentProps } from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { cn, focusRing } from '@/lib/cn';

function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        'h-control-height w-full min-w-0 rounded-tile bg-surface-container-lowest px-4 text-body-md text-on-surface',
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

export { Input };
