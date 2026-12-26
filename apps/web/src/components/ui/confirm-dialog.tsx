'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Modal, ModalFooter, ModalHeader, type ModalControl } from '@/components/ui/modal';
import { Notice } from '@/components/ui/notice';

interface ConfirmDialogProps extends ModalControl {
  title: string;
  /** What happens, and whether it can be undone. */
  children: ReactNode;
  /** The action itself, for example "Remove". Never "OK". */
  confirmLabel: string;
  pendingLabel: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
  /** Another dialog that `onConfirm` can open on top of this one. */
  nested?: ReactNode;
  /** Returns an error to show, or nothing when it worked and the dialog can close. */
  onConfirm: () => Promise<string | undefined>;
}

function ConfirmDialog({
  open,
  onOpenChange,
  returnFocusTo,
  title,
  children,
  confirmLabel,
  pendingLabel,
  cancelLabel = 'Cancel',
  variant = 'destructive',
  nested,
  onConfirm,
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
    <Modal open={open} onOpenChange={change} returnFocusTo={returnFocusTo}>
      <ModalHeader title={title} description={children} />
      {error && <Notice tone="error" title={error} />}
      <ModalFooter closeLabel={cancelLabel}>
        <Button variant={variant} pendingLabel={isPending && pendingLabel} onClick={confirm}>
          {confirmLabel}
        </Button>
      </ModalFooter>
      {nested}
    </Modal>
  );
}

export { ConfirmDialog };
