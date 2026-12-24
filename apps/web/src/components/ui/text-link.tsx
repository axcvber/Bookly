import type { ComponentProps } from 'react';
import Link from 'next/link';
import { cn, focusRing } from '@/lib/cn';

function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        'rounded-sm text-label-lg text-primary-strong underline-offset-4 hover:underline',
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

export { TextLink };
