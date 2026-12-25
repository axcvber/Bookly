'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { DayPicker, type DayPickerProps } from 'react-day-picker';
import { buttonVariants } from '@/components/ui/button';
import { cn, focusRing } from '@/lib/cn';

const navButton = cn(
  buttonVariants({ variant: 'ghost', size: 'icon' }),
  'size-11 aria-disabled:cursor-not-allowed aria-disabled:text-on-surface-variant/60',
);

const dayName = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' });

/** One month. The arrow keys move between days, Page Up and Down between months. */
function Calendar(props: DayPickerProps) {
  return (
    <DayPicker
      data-slot="calendar"
      weekStartsOn={1}
      // Every month is as high as the others, so nothing jumps.
      fixedWeeks
      showOutsideDays
      labels={{
        labelDayButton: (date, { today, selected }) =>
          [today && 'Today', dayName.format(date), selected && 'selected']
            .filter(Boolean)
            .join(', '),
      }}
      classNames={{
        months: 'relative',
        month_caption: 'flex h-11 items-center justify-center',
        caption_label: 'text-label-lg',
        nav: 'absolute inset-x-0 top-0 flex justify-between',
        button_previous: navButton,
        button_next: navButton,
        month_grid: 'mt-gutter-sm border-collapse',
        weekday: 'size-9 text-label-md text-on-surface-variant sm:w-11',
        day: 'group/day p-0 text-center',
        day_button: cn(
          'size-10 cursor-pointer rounded-tile text-label-lg tabular-nums transition-colors duration-150 ease-enter hover:bg-accent sm:size-11',
          'group-data-outside/day:text-on-surface-variant',
          'group-data-today/day:bg-primary-tint group-data-today/day:text-on-primary-tint',
          'group-data-selected/day:bg-primary group-data-selected/day:text-on-primary',
          'disabled:cursor-not-allowed disabled:bg-transparent disabled:text-on-surface-variant/60 disabled:line-through',
          focusRing,
        ),
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === 'left' ? (
            <ChevronLeftIcon aria-hidden />
          ) : (
            <ChevronRightIcon aria-hidden />
          ),
      }}
      {...props}
    />
  );
}

export { Calendar };
