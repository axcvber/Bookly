'use client';

import { createContext, useContext, useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface GroupState {
  name: string;
  value: string | null;
  onValueChange: (value: string) => void;
}

const GroupContext = createContext<GroupState | null>(null);

interface ChoiceGroupProps {
  /** Says what is being chosen, for screen readers. */
  label: string;
  value: string | null;
  onValueChange: (value: string) => void;
  className?: string;
  /** For an area that scrolls, when nothing in it can be chosen. */
  tabIndex?: number | undefined;
  /** Still visible, but nothing can be chosen, for example while others load. */
  isInert?: boolean;
  children: ReactNode;
}

/**
 * A real radio group made of native inputs, so that arrow keys, forms and
 * screen readers work by themselves. Used by every tile where one is chosen.
 */
export function ChoiceGroup({
  label,
  value,
  onValueChange,
  className,
  tabIndex,
  isInert = false,
  children,
}: ChoiceGroupProps) {
  const name = useId();
  return (
    <GroupContext value={{ name, value, onValueChange }}>
      <div
        role="radiogroup"
        aria-label={label}
        className={className}
        tabIndex={tabIndex}
        inert={isInert}
      >
        {children}
      </div>
    </GroupContext>
  );
}

interface ChoiceTileProps {
  value: string;
  disabled?: boolean | undefined;
  className?: string;
  children: ReactNode;
}

/** Everything inside turns to the on-accent colour when it is selected. */
export function ChoiceTile({ value, disabled, className, children }: ChoiceTileProps) {
  const group = useContext(GroupContext);
  if (!group) throw new Error('ChoiceTile needs a ChoiceGroup around it');
  return (
    <label
      className={cn(
        'group/tile relative flex cursor-pointer rounded-tile bg-surface-container-lowest text-on-surface',
        'transition-colors duration-150 ease-enter hover:bg-accent',
        'has-checked:bg-primary has-checked:text-on-primary has-checked:hover:bg-primary',
        // The colour of the page, so it has no fill there and does not look hovered.
        'has-disabled:cursor-not-allowed has-disabled:bg-surface-container has-disabled:text-on-surface-variant/60 has-disabled:hover:bg-surface-container',
        'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
        className,
      )}
    >
      <input
        type="radio"
        className="sr-only"
        name={group.name}
        value={value}
        checked={group.value === value}
        disabled={disabled}
        onChange={() => group.onValueChange(value)}
      />
      {children}
    </label>
  );
}

/** Secondary text that stays readable on the accent. */
export const secondaryText =
  'text-on-surface-variant group-has-checked/tile:text-on-primary group-has-disabled/tile:text-inherit';

/** Keeps its space when hidden, so selected tiles do not change size. */
export const checkIcon = 'invisible shrink-0 group-has-checked/tile:visible';
