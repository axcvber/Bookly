'use client';

import type { ReactNode, RefObject } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, type FormProps } from '@/components/ui/form';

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
  /**
   * Runs when it is completely gone. Open another page from here: Next.js keeps the
   * old page as it is, and would play the rest of the closing on the way back.
   */
  onClosed?: () => void;
  className?: string;
}

/** The window itself. Starts with a `ModalHeader`. */
function Modal(props: ModalProps) {
  const { open, onOpenChange, returnFocusTo, onClosed, children, className } = props;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onClosed?.();
      }}
    >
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

interface ModalFormProps extends Omit<FormProps, 'footer'> {
  isPending: boolean;
  submitLabel: string;
  /** For example "Saving…" */
  pendingLabel: string;
}

/** A form with its buttons in a modal. */
function ModalForm({ isPending, submitLabel, pendingLabel, ...form }: ModalFormProps) {
  return (
    <Form
      {...form}
      footer={
        <ModalFooter>
          <Button type="submit" pendingLabel={isPending && pendingLabel}>
            {submitLabel}
          </Button>
        </ModalFooter>
      }
    />
  );
}

export { Modal, ModalFooter, ModalForm, ModalHeader };
