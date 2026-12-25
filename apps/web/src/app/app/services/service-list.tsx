'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode, type RefObject } from 'react';
import type { MoveDirection, ServiceCategoryResponse, ServiceResponse } from '@bookly/shared';
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  EllipsisVerticalIcon,
  FolderPlusIcon,
  PencilIcon,
  PlusIcon,
  ScissorsIcon,
  Trash2Icon,
} from 'lucide-react';
import { PageHeading } from '@/components/dashboard/page-heading';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { cn, focusRing } from '@/lib/cn';
import { archiveService, deleteCategory, move, restoreService, type Kind } from './actions';
import { CategoryDialog } from './category-dialog';
import { ServiceDialog } from './service-dialog';

export interface Service extends ServiceResponse {
  /** For example "45 min · 10 min after" */
  time: string;
  /** For example "€85" */
  price: string;
  /** The price as its form shows it, such as "85.50" */
  typedPrice: string;
}

export interface Category extends ServiceCategoryResponse {
  services: Service[];
}

interface ServiceListProps {
  businessId: string;
  currency: string;
  categories: Category[];
  /** Without a category */
  others: Service[];
  archived: Service[];
}

/** What every row and block needs. */
interface Shared {
  businessId: string;
  /** Gets the focus when the part with the button is gone. */
  heading: RefObject<HTMLHeadingElement | null>;
  onEdit: (service: Service) => void;
  /** Tells screen readers what changed. */
  announce: (message: string) => void;
}

const panelClass =
  'flex flex-col gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad';
/** On a phone, both fit next to each other. */
const topButton = 'max-sm:grow max-sm:px-3';
const rowClass =
  'flex flex-wrap items-center gap-gutter-md rounded-tile bg-surface-container-low p-gutter-md';

export function ServiceList({
  businessId,
  currency,
  categories,
  others,
  archived,
}: ServiceListProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [adding, setAdding] = useState<Kind>();
  // Not in the row: in another category that is a new one, and would close it.
  const [editing, setEditing] = useState<Service>();
  const [isEditing, setIsEditing] = useState(false);
  const [message, setMessage] = useState('');
  const addService = useRef<HTMLButtonElement>(null);
  const addCategory = useRef<HTMLButtonElement>(null);
  const shared = {
    businessId,
    heading,
    announce: setMessage,
    onEdit: (service: Service) => {
      setEditing(service);
      setIsEditing(true);
    },
  };
  const isEmpty = categories.length === 0 && others.length === 0;
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeading
        ref={heading}
        actions={
          <>
            <Button
              ref={addCategory}
              variant="neutral"
              className={topButton}
              onClick={() => setAdding('service-categories')}
            >
              <FolderPlusIcon aria-hidden />
              Add category
            </Button>
            <Button ref={addService} className={topButton} onClick={() => setAdding('services')}>
              <PlusIcon aria-hidden />
              Add service
            </Button>
          </>
        }
      >
        Services
      </PageHeading>
      <p role="status" className="sr-only">
        {message}
      </p>
      {isEmpty && (
        <EmptyState icon={ScissorsIcon} title="No services yet">
          Add what customers can book, with a price and how long it takes.
        </EmptyState>
      )}
      {categories.map((category, index) => (
        <CategoryBlock
          key={category.id}
          {...shared}
          category={category}
          index={index}
          count={categories.length}
        />
      ))}
      {others.length > 0 && (
        <section
          aria-label={categories.length > 0 ? 'Other services' : 'All services'}
          className={panelClass}
        >
          {categories.length > 0 && <h2 className="text-headline-md">Other services</h2>}
          <Services {...shared} services={others} />
        </section>
      )}
      {archived.length > 0 && <Archived {...shared} services={archived} />}
      <ServiceDialog
        {...{ businessId, currency, categories }}
        open={adding === 'services'}
        onOpenChange={(open) => setAdding(open ? 'services' : undefined)}
        returnFocusTo={() => addService.current}
      />
      {editing && (
        <ServiceDialog
          {...{ businessId, currency, categories }}
          service={editing}
          open={isEditing}
          onOpenChange={setIsEditing}
          returnFocusTo={() => document.getElementById(actionsId(editing.id)) ?? heading.current}
        />
      )}
      <CategoryDialog
        businessId={businessId}
        open={adding === 'service-categories'}
        onOpenChange={(open) => setAdding(open ? 'service-categories' : undefined)}
        returnFocusTo={addCategory}
      />
    </div>
  );
}

interface CategoryBlockProps extends Shared {
  category: Category;
  index: number;
  count: number;
}

function CategoryBlock({ category, index, count, ...shared }: CategoryBlockProps) {
  const { businessId, heading, announce } = shared;
  const { id, name, services } = category;
  const [open, setOpen] = useState<'rename' | 'delete'>();
  const { trigger, error, start } = useMove(
    { businessId, kind: 'service-categories', id, name, index, count },
    announce,
  );
  return (
    <section aria-labelledby={`category-${id}`} className={panelClass}>
      <div className="-my-1 flex items-center justify-between gap-gutter-md">
        <h2 id={`category-${id}`} className="min-w-0 text-headline-md wrap-anywhere">
          {name}
        </h2>
        <ActionsMenu
          id={id}
          name={name}
          trigger={trigger}
          onEdit={() => setOpen('rename')}
          editLabel="Rename"
          variant="neutral"
          {...{ index, count, onMove: start }}
        >
          <DropdownMenuItem variant="destructive" onClick={() => setOpen('delete')}>
            <Trash2Icon aria-hidden /> Delete
          </DropdownMenuItem>
        </ActionsMenu>
      </div>
      {error && <Notice tone="error" title={error} />}
      {services.length > 0 ? (
        <Services {...shared} services={services} />
      ) : (
        <p className="text-body-md text-on-surface-variant">No services in this category yet.</p>
      )}
      <CategoryDialog
        {...{ businessId, category }}
        open={open === 'rename'}
        onOpenChange={() => setOpen(undefined)}
        returnFocusTo={trigger}
      />
      <ConfirmDialog
        open={open === 'delete'}
        onOpenChange={() => setOpen(undefined)}
        title={`Delete ${name}?`}
        confirmLabel="Delete category"
        pendingLabel="Deleting…"
        onConfirm={() => deleteCategory(businessId, id)}
        returnFocusTo={heading}
      >
        No service is deleted. The ones in this category move to “Other services”.
      </ConfirmDialog>
    </section>
  );
}

function Services({ services, ...shared }: Shared & { services: Service[] }) {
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

interface ServiceRowProps extends Shared {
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
    <li className={rowClass}>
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
      {error && (
        <div className="w-full">
          <Notice tone="error" title={error} />
        </div>
      )}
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
    </li>
  );
}

const actionsId = (id: string) => `actions-${id}`;

interface ActionsMenuProps {
  id: string;
  name: string;
  trigger: RefObject<HTMLButtonElement | null>;
  editLabel: string;
  onEdit: () => void;
  onMove: (direction: MoveDirection) => void;
  index: number;
  count: number;
  /** As in Button: surface on grey rows, neutral on white panels */
  variant?: 'surface' | 'neutral';
  /** The last entries */
  children: ReactNode;
}

function ActionsMenu(props: ActionsMenuProps) {
  const { id, name, trigger, editLabel, onEdit, onMove, index, count, children } = props;
  const { variant = 'surface' } = props;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={actionsId(id)}
        ref={trigger}
        render={<Button variant={variant} size="icon" aria-label={`Actions for ${name}`} />}
      >
        <EllipsisVerticalIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onEdit}>
          <PencilIcon aria-hidden /> {editLabel}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index === 0} onClick={() => onMove('up')}>
          <ArrowUpIcon aria-hidden /> Move up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index === count - 1} onClick={() => onMove('down')}>
          <ArrowDownIcon aria-hidden /> Move down
        </DropdownMenuItem>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface Movable {
  businessId: string;
  kind: Kind;
  id: string;
  name: string;
  index: number;
  count: number;
}

function useMove(item: Movable, announce: (message: string) => void) {
  const { businessId, kind, id, name, index, count } = item;
  const trigger = useRef<HTMLButtonElement>(null);
  const isMoving = useRef(false);
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!isMoving.current) return;
    isMoving.current = false;
    // The browser drops the focus when React moves the row in the page.
    trigger.current?.focus();
    announce(`${name} is now ${index + 1} of ${count}`);
  }, [index, count, name, announce]);

  const start = (direction: MoveDirection) => {
    isMoving.current = true;
    startTransition(async () => setError(await move(businessId, kind, id, direction)));
  };
  return { trigger, error, start };
}

function Archived({ services, ...shared }: Shared & { services: Service[] }) {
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
}: Shared & { service: Service }) {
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
    <li className={rowClass}>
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
      {error && (
        <div className="w-full">
          <Notice tone="error" title={error} />
        </div>
      )}
    </li>
  );
}
