'use client';

import { Switch as SwitchPrimitive } from '@base-ui/react/switch';
import { cn, focusRing } from '@/lib/cn';

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        // The ::after area makes it as easy to tap as other controls.
        'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-1 after:absolute after:-inset-x-1 after:-inset-y-3',
        'transition-colors duration-150 ease-enter data-checked:bg-primary data-unchecked:bg-surface-container-highest',
        'data-disabled:cursor-not-allowed data-disabled:opacity-50',
        focusRing,
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="size-5 rounded-full transition-[translate,background-color] duration-150 ease-enter data-checked:translate-x-5 data-checked:bg-on-primary data-unchecked:bg-on-surface-variant" />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
