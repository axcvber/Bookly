'use client';

import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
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
import type { FormState } from '@/lib/forms';
import { keepValues } from '@/lib/submit';

/** What the owner of a modal controls. Pass it on to `Modal`. */
export interface ModalControl {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Where the focus goes when it closes. Needed when the button that opened it
   * may be gone. A function is asked at that moment.
   */
  returnFocusTo?: RefObject<HTMLElement | null> | (() => HTMLElement | null) | undefined;
}

interface ModalProps extends ModalControl {
  /** Only exists while it is open, so its state starts fresh each time. */
  children: ReactNode;
  className?: string;
}

/** The window itself. Starts with a `ModalHeader`. */
function Modal({ open, onOpenChange, returnFocusTo, children, className }: ModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={className} {...(returnFocusTo && { finalFocus: returnFocusTo })}>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function ModalHeader({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return (
    <>
      <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
      {description && (
        <DialogDescription className="wrap-anywhere">{description}</DialogDescription>
      )}
    </>
  );
}

interface ModalFooterProps {
  closeLabel?: string;
  /** The button of the action, if there is one. */
  children?: ReactNode;
}

function ModalFooter({ closeLabel = 'Cancel', children }: ModalFooterProps) {
  return (
    <DialogFooter>
      <DialogClose render={<Button variant="neutral" />}>{closeLabel}</DialogClose>
      {children}
    </DialogFooter>
  );
}

interface ModalFormProps {
  /** All three from `useSaveAction` or `useActionState`. */
  state: FormState;
  action: (form: FormData) => void;
  isPending: boolean;
  submitLabel: string;
  /** For example "Saving…" */
  pendingLabel: string;
  /** Sent along, but not shown. */
  hidden?: Record<string, string>;
  /** The fields. */
  children: ReactNode;
}

/** A form that keeps what was typed and goes to the first mistake. */
function ModalForm(props: ModalFormProps) {
  const { state, action, isPending, submitLabel, pendingLabel, hidden = {}, children } = props;
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // The mistake can be scrolled out of view.
    if (state.fields) form.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus();
  }, [state]);
  return (
    <form
      ref={form}
      action={action}
      onSubmit={keepValues(action)}
      // Our own messages explain more than those of the browser.
      noValidate
      className="flex flex-col gap-gutter-lg"
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      {state.error && <Notice tone="error" title={state.error} />}
      <ModalFooter>
        <Button type="submit" pendingLabel={isPending && pendingLabel}>
          {submitLabel}
        </Button>
      </ModalFooter>
    </form>
  );
}

export { Modal, ModalFooter, ModalForm, ModalHeader };
