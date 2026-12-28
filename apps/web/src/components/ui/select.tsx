'use client';

import { Select as SelectPrimitive } from '@base-ui/react/select';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { controlClass } from '@/components/ui/control';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/cn';

export interface SelectOption {
  /** Empty for "none". Sent with the form. */
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  options: SelectOption[];
  /** Sends the value with a form. */
  name?: string;
  value?: string | undefined;
  defaultValue?: string | undefined;
  onValueChange?: (value: string) => void;
  /** Shown while the value is none of the options. */
  placeholder?: string | undefined;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  // From Field, or a name of its own:
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

/** From here on, people search instead of scrolling. */
const LONG = 20;

/** One of several options. A long list gets a search field. */
function Select({
  options,
  name,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  disabled = false,
  required = false,
  className,
  ...trigger
}: SelectProps) {
  const isLong = options.length > LONG;
  const list = (
    <SelectPrimitive.List>
      {options.map((option) => (
        <SelectPrimitive.Item
          key={option.value}
          value={option.value}
          label={option.label}
          disabled={option.disabled ?? false}
          className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-tile px-3 py-2 text-label-lg outline-none select-none data-disabled:cursor-not-allowed data-disabled:text-on-surface-variant/60 data-highlighted:bg-accent"
        >
          <SelectPrimitive.ItemText className="min-w-0 wrap-anywhere">
            {option.label}
          </SelectPrimitive.ItemText>
          <SelectPrimitive.ItemIndicator>
            <CheckIcon className="size-5 shrink-0 text-primary-strong" aria-hidden />
          </SelectPrimitive.ItemIndicator>
        </SelectPrimitive.Item>
      ))}
    </SelectPrimitive.List>
  );
  const select = (
    <SelectPrimitive.Root
      items={options}
      {...(name && { name })}
      {...(value !== undefined && { value })}
      {...(defaultValue !== undefined && { defaultValue })}
      onValueChange={(next: string | null) => onValueChange?.(next ?? '')}
      disabled={disabled}
      required={required}
    >
      <SelectPrimitive.Trigger
        data-slot="select"
        className={cn(
          controlClass,
          'flex h-control-height cursor-pointer items-center justify-between gap-gutter-sm text-left select-none hover:bg-accent',
          'data-disabled:cursor-not-allowed data-disabled:bg-surface-container-highest data-disabled:text-on-surface-variant/60',
          className,
        )}
        {...trigger}
      >
        <span className="min-w-0 truncate">
          <SelectPrimitive.Value>
            {(current: string | null) =>
              options.find((option) => option.value === (current ?? ''))?.label ?? (
                <span className="text-on-surface-variant">{placeholder}</span>
              )
            }
          </SelectPrimitive.Value>
        </span>
        <ChevronDownIcon className="size-5 shrink-0" aria-hidden />
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner
          // Below the field, also in a modal, and not on top of it like on a Mac.
          className="z-60 outline-none"
          sideOffset={4}
          alignItemWithTrigger={false}
        >
          <SelectPrimitive.Popup
            className={cn(
              'flex max-h-[min(var(--available-height),22rem)] w-max max-w-(--available-width) min-w-(--anchor-width) flex-col overflow-hidden rounded-panel bg-surface-container-lowest text-on-surface shadow-floating outline-none',
              'transition-opacity duration-[220ms] ease-enter data-ending-style:opacity-0 data-ending-style:duration-150 data-ending-style:ease-exit data-starting-style:opacity-0',
            )}
          >
            {isLong && (
              // Room for its focus ring, which the list would cover.
              <div className="shrink-0 p-3 pb-2">
                <SelectPrimitive.Input
                  aria-label="Search the list"
                  placeholder="Search"
                  className={cn(controlClass, 'h-11')}
                />
              </div>
            )}
            {isLong && (
              <SelectPrimitive.Empty className="px-6 text-body-md text-on-surface-variant not-empty:py-4">
                Nothing found.
              </SelectPrimitive.Empty>
            )}
            <ScrollArea
              className="flex-1"
              // The highlighted entry keeps its distance from the edges.
              viewportClassName={cn('scroll-py-2 px-3 pb-2', isLong ? 'pt-1' : 'pt-2')}
            >
              {list}
            </ScrollArea>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
  if (!isLong) return select;
  return <SelectPrimitive.FilterProvider autoHighlight>{select}</SelectPrimitive.FilterProvider>;
}

export { Select };
