'use client';

import { useState, type ReactNode, type RefObject } from 'react';
import { PencilIcon, TrashIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListRow } from '@/components/ui/list-row';
import type { ModalControl } from '@/components/ui/modal';

interface ScheduleEntryProps {
  /** Which days, such as "28 – 30 December" */
  days: string;
  detail?: string | null | undefined;
  badges: ReactNode;
  /** Shows the form. Without it, the entry cannot be changed. */
  editDialog?: ((control: ModalControl) => ReactNode) | undefined;
  removal?:
    | {
        /** Such as "Remove" or "Withdraw" */
        label: string;
        pendingLabel: string;
        /** What happens then. */
        text: string;
        run: () => Promise<string | undefined>;
        /** Another dialog that it can open on top. */
        nested?: ReactNode;
      }
    | undefined;
  /** Gets the focus when the entry is gone. */
  heading: RefObject<HTMLHeadingElement | null>;
  /** More buttons, below the rest. */
  children?: ReactNode;
}

/** One line of the overrides, time off or holidays. */
export function ScheduleEntry(props: ScheduleEntryProps) {
  const { days, detail, badges, editDialog, removal, heading, children } = props;
  const [open, setOpen] = useState<'edit' | 'remove'>();
  const close = () => setOpen(undefined);
  return (
    <ListRow>
      <div className="min-w-36 flex-1">
        <p className="text-body-strong wrap-anywhere">{days}</p>
        {detail && <p className="text-label-md wrap-anywhere text-on-surface-variant">{detail}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-gutter-sm max-sm:order-1 max-sm:w-full">
        {badges}
      </div>
      {(editDialog ?? removal) && (
        <div className="flex">
          {editDialog && (
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={`Edit ${days}`}
              onClick={() => setOpen('edit')}
            >
              <PencilIcon aria-hidden />
            </Button>
          )}
          {removal && (
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={`${removal.label} ${days}`}
              onClick={() => setOpen('remove')}
            >
              <TrashIcon aria-hidden />
            </Button>
          )}
        </div>
      )}
      {children && <div className="order-2 w-full">{children}</div>}
      {/* The focus goes back to the button by itself, because that stays. */}
      {editDialog?.({ open: open === 'edit', onOpenChange: close })}
      {removal && (
        <ConfirmDialog
          open={open === 'remove'}
          onOpenChange={close}
          title={`${removal.label} ${days}?`}
          confirmLabel={removal.label}
          pendingLabel={removal.pendingLabel}
          onConfirm={removal.run}
          returnFocusTo={heading}
          nested={removal.nested}
        >
          {removal.text}
        </ConfirmDialog>
      )}
    </ListRow>
  );
}
