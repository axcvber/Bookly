'use client';

import { useId, useState } from 'react';
import { CalendarIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { controlClass } from '@/components/ui/control';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/cn';
import { formatDay } from '@/lib/format';

interface DatePickerProps {
  /** Such as 2026-12-28, or empty. */
  value: string;
  onChange: (date: string) => void;
  /** Where the business is, which can be another day than in the browser. */
  today: string;
  /** The first day that can be chosen. */
  min?: string;
  /** The last day that can be chosen. */
  max?: string;
  /** Shows a button with an icon and this name, instead of a field with the day. */
  buttonLabel?: string;
  /** `neutral` on white panels. */
  buttonVariant?: 'surface' | 'neutral';
  /** To send it with a form. */
  name?: string;
  /** Names the calendar. */
  label: string;
  // From Field:
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

// The calendar counts in Date objects at midnight of the browser. They exist only
// here; everything else uses text.
const toDate = (text: string) => {
  const [year = 0, month = 1, day = 1] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
};
const toText = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

/** Unless `buttonLabel` is set, put it in a Field. */
function DatePicker(props: DatePickerProps) {
  const { value, onChange, today, min, max, buttonLabel, buttonVariant = 'surface' } = props;
  const { name, label, id, 'aria-describedby': describedBy, 'aria-invalid': isInvalid } = props;
  const [isOpen, setIsOpen] = useState(false);
  const valueId = useId();
  const day = value ? formatDay(value, today, 'en-GB') : 'Choose a day';
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      {buttonLabel ? (
        <PopoverTrigger
          render={<Button variant={buttonVariant} size="icon" aria-label={buttonLabel} />}
        >
          <CalendarIcon aria-hidden />
        </PopoverTrigger>
      ) : (
        <PopoverTrigger
          id={id}
          aria-invalid={isInvalid}
          // The label of the field replaces the text of the button, so this adds it again.
          aria-describedby={cn(valueId, describedBy)}
          className={cn(
            controlClass,
            'flex h-control-height cursor-pointer items-center justify-between gap-gutter-sm text-left hover:bg-accent',
          )}
        >
          <span id={valueId} className={cn('truncate', !value && 'text-on-surface-variant')}>
            {day}
          </span>
          <CalendarIcon className="size-5 shrink-0" aria-hidden />
        </PopoverTrigger>
      )}
      {name && <input type="hidden" name={name} value={value} />}
      {/* The calendar itself decides which day gets the focus. */}
      <PopoverContent aria-label={label} initialFocus={false}>
        <Calendar
          mode="single"
          required
          autoFocus
          selected={value ? toDate(value) : undefined}
          defaultMonth={toDate(value || (min ?? today))}
          today={toDate(today)}
          disabled={[
            ...(min ? [{ before: toDate(min) }] : []),
            ...(max ? [{ after: toDate(max) }] : []),
          ]}
          onSelect={(date) => {
            onChange(toText(date));
            setIsOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker };
