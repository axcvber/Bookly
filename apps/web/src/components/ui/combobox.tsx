'use client';

import { useState, type ReactNode } from 'react';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { controlClass } from '@/components/ui/control';
import { cn } from '@/lib/cn';

export interface Suggestion {
  id: string;
  label: string;
  /** Tells entries with the same label apart. */
  detail?: string | undefined;
}

interface ComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Already filtered. They open below the field while there are some. */
  suggestions: Suggestion[];
  onSelect: (suggestion: Suggestion) => void;
  /** Names the list, for example "Saved customers". */
  listLabel: string;
  name?: string;
  maxLength?: number;
  // From Field:
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

/** A text field that suggests entries. Any other text is fine as well. Put it in a Field. */
function Combobox(props: ComboboxProps) {
  const { value, onValueChange, suggestions, onSelect, listLabel, ...control } = props;
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Autocomplete.Root
      // While it is open, screen readers skip everything else, so never without entries.
      open={isOpen && suggestions.length > 0}
      onOpenChange={setIsOpen}
      // They are filtered on the server.
      mode="none"
      items={suggestions}
      itemToStringValue={({ label }: Suggestion) => label}
      value={value}
      onValueChange={onValueChange}
    >
      <Autocomplete.Input
        {...control}
        // The browser would put its own suggestions on top.
        autoComplete="off"
        className={cn(controlClass, 'h-control-height')}
      />
      <Autocomplete.Portal>
        <Autocomplete.Positioner className="z-60 outline-none" sideOffset={4}>
          <Autocomplete.Popup
            aria-label={listLabel}
            className={cn(
              'max-h-(--available-height) w-(--anchor-width) overflow-y-auto rounded-panel bg-surface-container-lowest p-gutter-sm text-on-surface shadow-floating outline-none',
              'transition-opacity duration-[220ms] ease-enter data-ending-style:opacity-0 data-ending-style:duration-150 data-ending-style:ease-exit data-starting-style:opacity-0',
            )}
          >
            <Autocomplete.List aria-label={listLabel}>
              {(suggestion: Suggestion): ReactNode => (
                <Autocomplete.Item
                  key={suggestion.id}
                  value={suggestion}
                  onClick={() => onSelect(suggestion)}
                  className="flex min-h-control-height cursor-pointer flex-col justify-center rounded-tile px-gutter-md py-gutter-xs outline-none data-highlighted:bg-accent"
                >
                  <span className="text-body-strong wrap-anywhere">{suggestion.label}</span>
                  {suggestion.detail && (
                    <span className="text-label-md wrap-anywhere text-on-surface-variant">
                      {suggestion.detail}
                    </span>
                  )}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}

export { Combobox };
