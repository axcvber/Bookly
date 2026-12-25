'use client';

import { useState } from 'react';
import { ArchiveIcon } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ListRow } from '@/components/ui/list-row';
import { archiveService } from '../_lib/actions';
import { ActionsMenu } from './actions-menu';
import type { ListContext, Service } from '../_lib/types';
import { useMove } from '../_lib/use-move';

export function ServiceRows({ services, ...shared }: ListContext & { services: Service[] }) {
  return (
    <ul className="flex flex-col gap-gutter-sm">
      {services.map((service, index) => (
        <ServiceRow
          key={service.id}
          {...shared}
          service={service}
          index={index}
          count={services.length}
        />
      ))}
    </ul>
  );
}

interface ServiceRowProps extends ListContext {
  service: Service;
  index: number;
  count: number;
}

function ServiceRow({ service, index, count, ...shared }: ServiceRowProps) {
  const { businessId, heading, announce, onEdit } = shared;
  const { id, name, description } = service;
  const [isArchiving, setIsArchiving] = useState(false);
  const { trigger, error, start } = useMove(
    { businessId, kind: 'services', id, name, index, count },
    announce,
  );
  return (
    <ListRow error={error}>
      <div className="min-w-0 flex-1">
        <p className="text-body-strong wrap-anywhere">{name}</p>
        <p className="text-label-md text-on-surface-variant tabular-nums">{service.time}</p>
        {description && (
          <p className="mt-gutter-xs line-clamp-2 text-label-md wrap-anywhere text-on-surface-variant">
            {description}
          </p>
        )}
      </div>
      <p className="text-title-md tabular-nums">{service.price}</p>
      <ActionsMenu
        id={id}
        name={name}
        trigger={trigger}
        onEdit={() => onEdit(service)}
        editLabel="Edit"
        {...{ index, count, onMove: start }}
      >
        <DropdownMenuItem onClick={() => setIsArchiving(true)}>
          <ArchiveIcon aria-hidden /> Archive
        </DropdownMenuItem>
      </ActionsMenu>
      <ConfirmDialog
        open={isArchiving}
        onOpenChange={setIsArchiving}
        title={`Archive ${name}?`}
        confirmLabel="Archive"
        pendingLabel="Archiving…"
        variant="default"
        onConfirm={() => archiveService(businessId, id)}
        returnFocusTo={heading}
      >
        Customers can no longer book it. You can restore it at any time.
      </ConfirmDialog>
    </ListRow>
  );
}
