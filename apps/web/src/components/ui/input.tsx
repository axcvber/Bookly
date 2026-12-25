import type { ComponentProps } from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { controlClass } from '@/components/ui/control';
import { cn } from '@/lib/cn';

function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(controlClass, 'h-control-height', className)}
      {...props}
    />
  );
}

export { Input };
