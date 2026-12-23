'use client';

import type { ReactNode } from 'react';
import { Progress as ProgressPrimitive } from '@base-ui/react/progress';
import { cn } from '@/lib/cn';

interface ProgressProps {
  label: ReactNode;
  /** 0 to 100 */
  value: number;
  /** Shown instead of the percentage, for example "148 bookings". */
  valueText?: string;
  className?: string;
  /** For example bg-staff-blue */
  barClassName?: string;
}

function Progress({ label, value, valueText, className, barClassName }: ProgressProps) {
  return (
    <ProgressPrimitive.Root
      value={value}
      {...(valueText && { getAriaValueText: () => valueText })}
      className={cn('grid grid-cols-[1fr_auto] items-center gap-2', className)}
    >
      <ProgressPrimitive.Label className="text-body-strong text-on-surface">
        {label}
      </ProgressPrimitive.Label>
      <span className="text-label-md text-on-surface-variant tabular-nums" aria-hidden>
        {valueText ?? `${value}%`}
      </span>
      <ProgressPrimitive.Track className="col-span-2 h-3 overflow-hidden rounded-full bg-surface-container-highest">
        <ProgressPrimitive.Indicator
          className={cn('h-full rounded-full bg-primary', barClassName)}
        />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  );
}

export { Progress };
