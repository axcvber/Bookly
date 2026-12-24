'use client';

import { useState, type ComponentProps } from 'react';
import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn, focusRing } from '@/lib/cn';

function PasswordInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const [isVisible, setIsVisible] = useState(false);
  const Icon = isVisible ? EyeOffIcon : EyeIcon;
  return (
    <div className="relative">
      <Input {...props} type={isVisible ? 'text' : 'password'} className={cn('pr-14', className)} />
      <button
        type="button"
        aria-label="Show password"
        aria-pressed={isVisible}
        onClick={() => setIsVisible(!isVisible)}
        className={cn(
          'absolute top-1 right-1 flex size-11 cursor-pointer items-center justify-center rounded-tile hover:bg-accent',
          focusRing,
        )}
      >
        <Icon className="size-5" aria-hidden />
      </button>
    </div>
  );
}

export { PasswordInput };
