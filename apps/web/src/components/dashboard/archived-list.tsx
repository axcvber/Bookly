'use client';

import { useState, useTransition, type RefObject } from 'react';
import { ArchiveRestoreIcon, ChevronDownIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListRow } from '@/components/ui/list-row';
import { cn, focusRing } from '@/lib/cn';

interface ArchivedItem {
  id: string;
  name: string;
  /** For example "45 min · €85" */
  detail?: string | null;
  canDelete?: boolean;
}

interface ArchivedListProps {
  /** For example "Archived services" */
  title: string;
  items: ArchivedItem[];
  /** Returns what went wrong, or nothing. */
  onRestore: (id: string) => Promise<string | undefined>;
  /** For entries with `canDelete`. Also returns what went wrong. */
  onDelete?: (id: string) => Promise<string | undefined>;
  /** Gets the focus when the row with the button is gone. */
  heading: RefObject<HTMLElement | null>;
  /** Tells screen readers what changed. */
  announce: (message: string) => void;
}

/** A closed section at the end of a page. Shows nothing without entries. */
export function ArchivedList({ title, items, ...row }: ArchivedListProps) {
  if (items.length === 0) return null;
  return (
    <details className="group rounded-panel bg-surface-container-lowest">
      <summary
        className={cn(
          'flex cursor-pointer list-none items-center justify-between rounded-panel p-panel-pad text-title-md [&::-webkit-details-marker]:hidden',
          focusRing,
        )}
      >
        {title} ({items.length})
        <ChevronDownIcon className="size-5 group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="flex flex-col gap-gutter-sm px-panel-pad pb-panel-pad">
        {items.map((item) => (
          <ArchivedRow key={item.id} {...row} item={item} />
        ))}
      </ul>
    </details>
  );
}

interface ArchivedRowProps extends Omit<ArchivedListProps, 'title' | 'items'> {
  item: ArchivedItem;
}

function ArchivedRow({ item: { id, name, detail, canDelete }, ...props }: ArchivedRowProps) {
  const { onRestore, onDelete, heading, announce } = props;
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const restore = () =>
    startTransition(async () => {
      const problem = await onRestore(id);
      setError(problem);
      if (problem) return;
      heading.current?.focus();
      announce(`${name} is restored`);
    });
  return (
    <ListRow error={error}>
      <div className="min-w-0 flex-1">
        <p className="text-body-strong wrap-anywhere">{name}</p>
        {detail && <p className="text-label-md text-on-surface-variant tabular-nums">{detail}</p>}
      </div>
      <Button variant="surface" pendingLabel={isPending && 'Restoring…'} onClick={restore}>
        <ArchiveRestoreIcon aria-hidden />
        Restore<span className="sr-only"> {name}</span>
      </Button>
      {onDelete && canDelete && (
        <>
          <Button
            variant="surface"
            size="icon"
            aria-label={`Delete ${name} permanently`}
            onClick={() => setIsAsking(true)}
          >
            <Trash2Icon aria-hidden />
          </Button>
          <ConfirmDialog
            open={isAsking}
            onOpenChange={setIsAsking}
            title={`Delete ${name} permanently?`}
            confirmLabel="Delete"
            pendingLabel="Deleting…"
            onConfirm={async () => {
              const problem = await onDelete(id);
              if (!problem) announce(`${name} is deleted`);
              return problem;
            }}
            returnFocusTo={heading}
          >
            Everything saved about them goes, too. This cannot be undone.
          </ConfirmDialog>
        </>
      )}
    </ListRow>
  );
}
