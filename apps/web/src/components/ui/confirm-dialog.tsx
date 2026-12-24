'use client';

import { useState, useTransition, type ReactNode, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Notice } from '@/components/ui/notice';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What happens, and whether it can be undone. */
  children: ReactNode;
  /** The action itself, for example "Remove". Never "OK". */
  confirmLabel: string;
  pendingLabel: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
  /** Returns an error to show, or nothing when it worked and the dialog can close. */
  onConfirm: () => Promise<string | undefined>;
  /** Where the focus goes back to when the button that opened it is gone. */
  returnFocusTo?: RefObject<HTMLElement | null>;
}

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirmLabel,
  pendingLabel,
  cancelLabel = 'Go back',
  variant = 'destructive',
  onConfirm,
  returnFocusTo,
}: ConfirmDialogProps) {
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const change = (next: boolean) => {
    if (isPending) return;
    setError(undefined);
    onOpenChange(next);
  };
  const confirm = () =>
    startTransition(async () => {
      const problem = await onConfirm();
      if (problem) setError(problem);
      else onOpenChange(false);
    });

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent {...(returnFocusTo && { finalFocus: returnFocusTo })}>
        <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
        <DialogDescription className="wrap-anywhere">{children}</DialogDescription>
        {error && <Notice tone="error" title={error} />}
        <DialogFooter>
          <DialogClose render={<Button variant="neutral" />}>{cancelLabel}</DialogClose>
          <Button variant={variant} pendingLabel={isPending && pendingLabel} onClick={confirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { ConfirmDialog };
