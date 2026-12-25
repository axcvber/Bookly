import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';

/**
 * The browser's own field, so it works with the keyboard and opens the picker of
 * a phone. Its value is always like 09:00, however the browser writes it.
 */
function TimeInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <Input
      type="time"
      className={cn(
        // Smaller text on a phone would make Safari zoom in.
        'h-11 w-auto min-w-18 shrink-0 px-3 tabular-nums xl:text-label-md [&::-webkit-calendar-picker-indicator]:hidden',
        className,
      )}
      {...props}
    />
  );
}

export { TimeInput };
