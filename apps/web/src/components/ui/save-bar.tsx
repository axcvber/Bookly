import { PencilLineIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';

interface SaveBarProps {
  /** Something has to be fixed first. */
  isDisabled?: boolean;
  isPending?: boolean;
  error?: string | undefined;
  onSave: () => void;
  onDiscard: () => void;
}

/**
 * Stays at the bottom of the window while there are unsaved changes. Put it last
 * in the part of the page that it should follow.
 */
function SaveBar({ isDisabled, isPending = false, error, onSave, onDiscard }: SaveBarProps) {
  return (
    <div
      role="group"
      aria-label="Unsaved changes"
      className="sticky bottom-gutter-md isolate z-30 lg:bottom-page-margin"
    >
      {/* Dims the page behind it. White on white would be easy to miss. */}
      <div
        className="pointer-events-none absolute -inset-x-gutter-md -top-20 -bottom-gutter-md -z-10 bg-linear-to-t from-inverse-surface/45 to-transparent lg:-inset-x-page-margin lg:-bottom-page-margin"
        aria-hidden
      />
      <div className="flex flex-col gap-gutter-md rounded-panel bg-surface-container-lowest p-gutter-lg shadow-floating">
        {error && <Notice tone="error" title={error} />}
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <p className="flex items-center gap-gutter-sm text-body-strong">
            <PencilLineIcon className="size-5 text-error" aria-hidden />
            Unsaved changes
          </p>
          <div className="flex gap-gutter-md max-sm:w-full max-sm:justify-between">
            <Button variant="neutral" disabled={isPending} onClick={onDiscard}>
              Discard
            </Button>
            <Button
              disabled={Boolean(isDisabled)}
              pendingLabel={isPending && 'Saving…'}
              onClick={onSave}
            >
              Save
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export { SaveBar };
