import type { Ref } from 'react';
import { Button } from '@/components/ui/button';
import type { FormState } from '@/lib/forms/form-state';

interface SaveRowProps {
  label: string;
  state: FormState;
  isPending: boolean;
  /** Something changed since the last answer, so that no longer counts. */
  isChanged: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
}

/** The button of a form that stays on the page, and how saving went. */
export function SaveRow({ label, state, isPending, isChanged, buttonRef }: SaveRowProps) {
  const isCurrent = !isPending && !isChanged;
  return (
    <div className="flex flex-wrap items-center gap-gutter-md">
      <Button ref={buttonRef} type="submit" pendingLabel={isPending && 'Saving…'}>
        {label}
      </Button>
      <p role="status" className="text-label-lg text-on-surface-variant">
        {state.fields && isCurrent && 'Not saved. Check the marked fields.'}
        {state.isSaved && isCurrent && 'Saved'}
      </p>
    </div>
  );
}
