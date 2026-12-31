'use client';

import { useState } from 'react';
import { ArchiveIcon } from 'lucide-react';
import { ActionsMenu } from '@/components/dashboard/actions-menu';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ListRow } from '@/components/ui/list-row';
import { useMove } from '@/hooks/use-move';
import { archiveService, move } from '../_lib/actions';
import type { ListContext, Service } from '../_lib/types';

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
  const { trigger, error, start } = useMove({
    ...{ name, index, count, announce },
    move: (direction) => move(businessId, 'services', id, direction),
  });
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
        {/* Too long to be next to the name on a phone. */}
        {service.isUnpayable && (
          <Badge variant="destructive" className="mt-gutter-xs">
            Not bookable without Stripe
          </Badge>
        )}
      </div>
      {service.isUnoffered && <Badge variant="destructive">Nobody offers this</Badge>}
      <div className="text-right tabular-nums">
        <p className="text-title-md">{service.price}</p>
        {service.payment && (
          <p className="text-label-md text-on-surface-variant">{service.payment}</p>
        )}
      </div>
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
