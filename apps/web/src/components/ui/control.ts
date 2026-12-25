import { cn, focusRing } from '@/lib/cn';

/**
 * What all text fields share. They are grey, because forms are on white panels.
 * On the grey page, give them bg-surface-container-lowest.
 */
export const controlClass = cn(
  'w-full min-w-0 rounded-tile bg-surface-container px-4 text-body-md text-on-surface',
  'transition-colors duration-150 ease-enter placeholder:text-on-surface-variant',
  'disabled:cursor-not-allowed disabled:bg-surface-container-highest disabled:text-on-surface-variant/60',
  'aria-invalid:bg-error-container/50 aria-invalid:outline-2 aria-invalid:outline-error',
  focusRing,
);
