import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDownIcon, PlusIcon, XIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { MAX_BREAKS, suggestBreak, type DayHours } from './day-hours';
import { TimeRange } from './time-range';

interface DayBreaksProps {
  day: DayHours;
  /** Such as "on Monday", so that screen readers know which day it is. */
  when: string;
  onChange: (day: DayHours) => void;
  /** The break with a mistake. The list then opens by itself. */
  wrongIndex?: number | undefined;
  describedBy?: string;
  /** Shows the list from the start. */
  defaultOpen?: boolean;
  /** Around the label and the list, which come after the button. */
  className?: string;
  /** Written next to the list where there is room for it. */
  labelClassName?: string;
  fieldClassName?: string;
}

/**
 * A button that opens the list of breaks, or adds the first one. Both are separate
 * elements, so that a row can place them apart.
 */
export function DayBreaks(props: DayBreaksProps) {
  const {
    day,
    when,
    onChange,
    wrongIndex,
    describedBy,
    className,
    labelClassName,
    fieldClassName,
  } = props;
  const { breaks } = day;
  const [isOpen, setIsOpen] = useState(props.defaultOpen ?? false);
  // Kept, so that the list does not close at the moment the mistake is fixed.
  if (wrongIndex !== undefined && !isOpen) setIsOpen(true);
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const add = () => {
    flushSync(() => {
      setIsOpen(true);
      onChange({ ...day, breaks: [...breaks, suggestBreak(day)] });
    });
    list.current?.querySelector<HTMLElement>('li:last-child input')?.focus();
  };
  const change = (index: number, next: DayHours['breaks'][number]) =>
    onChange({
      ...day,
      breaks: breaks.map((before, other) => (other === index ? next : before)),
    });
  const remove = (index: number) => {
    flushSync(() => onChange({ ...day, breaks: breaks.filter((_, other) => other !== index) }));
    button.current?.focus();
  };

  if (breaks.length === 0) {
    return (
      <Button
        ref={button}
        variant="ghost"
        className="h-11 justify-self-end px-3"
        aria-label={`Add break ${when}`}
        onClick={add}
      >
        <PlusIcon aria-hidden />
        Add break
      </Button>
    );
  }
  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        className="h-11 justify-self-end px-3"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={() => setIsOpen(!isOpen)}
      >
        Breaks{' '}
        <Badge variant="neutral" className="px-2 py-0.5">
          {breaks.length}
        </Badge>{' '}
        <span className="sr-only">{when}</span>
        <ChevronDownIcon
          className={cn('transition-transform duration-150 ease-enter', isOpen && 'rotate-180')}
          aria-hidden
        />
      </Button>
      {isOpen && (
        <div id={id} className={className}>
          {/* The button already says it to screen readers. */}
          <p className={cn('hidden', labelClassName)} aria-hidden>
            Breaks
          </p>
          <div className="flex flex-col items-start gap-gutter-sm">
            <ul ref={list} className="flex flex-col gap-gutter-sm">
              {breaks.map((item, index) => (
                // They have no identity of their own, and their fields hold no state.
                <li key={index} className="flex items-center gap-gutter-sm">
                  <TimeRange
                    {...item}
                    label={`Break ${index + 1} ${when}`}
                    onChange={(next) => change(index, next)}
                    isWrong={index === wrongIndex}
                    describedBy={describedBy}
                    {...(fieldClassName && { className: fieldClassName })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label={`Remove break ${index + 1} ${when}`}
                    onClick={() => remove(index)}
                  >
                    <XIcon aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
            <Button
              variant="ghost"
              className="h-11 px-3"
              aria-label={`Add break ${when}`}
              disabled={breaks.length >= MAX_BREAKS}
              onClick={add}
            >
              <PlusIcon aria-hidden />
              Add break
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
