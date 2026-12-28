'use client';

import { useRef, useState } from 'react';
import { DownloadIcon, Trash2Icon } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListRow } from '@/components/ui/list-row';
import { Modal, ModalFooter, ModalHeader } from '@/components/ui/modal';
import { Panel } from '@/components/ui/panel';
import { useFreshPage } from '@/hooks/use-fresh-page';
import { eraseCustomer } from '../../_lib/actions';
import type { CustomerDetails } from '../../_lib/types';

interface CustomerDataProps {
  businessId: string;
  customer: CustomerDetails;
}

/** What customers can ask for: a copy of their data, and to be forgotten. */
export function CustomerData({ businessId, customer }: CustomerDataProps) {
  const { id, name, upcoming } = customer;
  const [isOpen, setIsOpen] = useState(false);
  const [isErased, setIsErased] = useState(false);
  const eraseButton = useRef<HTMLButtonElement>(null);
  // Next.js would keep the list with this customer in memory.
  useFreshPage(isErased ? '/app/customers' : undefined);
  const dialog = { open: isOpen, onOpenChange: setIsOpen, returnFocusTo: eraseButton };
  return (
    <Panel title="Customer’s data">
      <p className="text-body-md text-on-surface-variant">
        Customers can ask for a copy of everything that is saved about them, or to be forgotten.
      </p>
      <div className="flex flex-wrap gap-gutter-sm">
        {/* A file, not a page: no link of Next.js. */}
        <a
          href={`/app/customers/${id}/export?businessId=${businessId}`}
          className={buttonVariants({ variant: 'neutral' })}
        >
          <DownloadIcon aria-hidden />
          Export data
        </a>
        <Button ref={eraseButton} variant="destructive" onClick={() => setIsOpen(true)}>
          <Trash2Icon aria-hidden />
          Erase customer
        </Button>
      </div>
      {upcoming.length > 0 ? (
        <Modal {...dialog}>
          <ModalHeader
            title={`${name} cannot be erased yet`}
            description="Cancel what is still booked first, so that the customer hears about it."
          />
          <ul className="flex flex-col gap-gutter-sm">
            {upcoming.map(({ id: appointmentId, when, what }) => (
              <ListRow key={appointmentId}>
                <div className="min-w-0 flex-1">
                  <p className="text-body-strong tabular-nums">{when}</p>
                  <p className="text-label-md wrap-anywhere text-on-surface-variant">{what}</p>
                </div>
              </ListRow>
            ))}
          </ul>
          <ModalFooter closeLabel="Go back" />
        </Modal>
      ) : (
        <ConfirmDialog
          {...dialog}
          title={`Erase ${name}?`}
          confirmLabel="Erase for good"
          pendingLabel="Erasing…"
          onConfirm={async () => {
            const error = await eraseCustomer(businessId, id);
            if (!error) setIsErased(true);
            return error;
          }}
        >
          The name, contact details and notes are deleted, and links in earlier emails stop working.
          The appointments stay in your calendar as “Erased customer”. This cannot be undone.
        </ConfirmDialog>
      )}
    </Panel>
  );
}
