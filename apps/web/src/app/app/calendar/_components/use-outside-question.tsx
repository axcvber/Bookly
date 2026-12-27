import { useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { AppointmentState } from '../_lib/appointment-actions';

/**
 * Saves an appointment and asks when it is outside the working time. Show `dialog`
 * inside of the form, so that closing it does not close the form, too.
 */
export function useOutsideQuestion(confirmLabel: string): {
  dialog: ReactNode;
  check: (run: (isAccepted: boolean) => Promise<AppointmentState>) => Promise<AppointmentState>;
} {
  const [answer, setAnswer] = useState<(isAccepted: boolean) => void>();
  const check = async (run: (isAccepted: boolean) => Promise<AppointmentState>) => {
    const result = await run(false);
    if (!result.isOutside) return result;
    const isAccepted = await new Promise<boolean>((resolve) => setAnswer(() => resolve));
    setAnswer(undefined);
    return isAccepted ? run(true) : {};
  };
  const dialog = (
    <ConfirmDialog
      open={answer !== undefined}
      // Only the first answer counts: confirming closes it as well.
      onOpenChange={() => answer?.(false)}
      title="Outside the working time"
      confirmLabel={confirmLabel}
      pendingLabel="Saving…"
      cancelLabel="Go back"
      variant="default"
      onConfirm={() => {
        answer?.(true);
        return Promise.resolve(undefined);
      }}
    >
      This person does not work then, has a break or has time off. The buffers count, too.
    </ConfirmDialog>
  );
  return { dialog, check };
}
