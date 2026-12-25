'use client';

import { useState, useTransition } from 'react';
import { ArchiveRestoreIcon, ChevronDownIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { cn, focusRing } from '@/lib/cn';
import { restoreService } from '../_lib/actions';
import type { ListContext, Service } from '../_lib/types';

export function ArchivedServices({ services, ...shared }: ListContext & { services: Service[] }) {
  return (
    <details className="group rounded-panel bg-surface-container-lowest">
      <summary
        className={cn(
          'flex cursor-pointer list-none items-center justify-between rounded-panel p-panel-pad text-title-md [&::-webkit-details-marker]:hidden',
          focusRing,
        )}
      >
        Archived services ({services.length})
        <ChevronDownIcon className="size-5 group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="flex flex-col gap-gutter-sm px-panel-pad pb-panel-pad">
        {services.map((service) => (
          <ArchivedRow key={service.id} {...shared} service={service} />
        ))}
      </ul>
    </details>
  );
}

function ArchivedRow({
  businessId,
  heading,
  announce,
  service: { id, name, time, price },
}: ListContext & { service: Service }) {
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const restore = () =>
    startTransition(async () => {
      const problem = await restoreService(businessId, id);
      setError(problem);
      if (problem) return;
      heading.current?.focus();
      announce(`${name} is restored`);
    });
  return (
    <ListRow error={error}>
      <div className="min-w-0 flex-1">
        <p className="text-body-strong wrap-anywhere">{name}</p>
        <p className="text-label-md text-on-surface-variant tabular-nums">
          {time} · {price}
        </p>
      </div>
      <Button variant="surface" pendingLabel={isPending && 'Restoring…'} onClick={restore}>
        <ArchiveRestoreIcon aria-hidden />
        Restore<span className="sr-only"> {name}</span>
      </Button>
    </ListRow>
  );
}
