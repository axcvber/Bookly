'use client';

import { useState } from 'react';
import { Trash2Icon } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { deleteCategory } from '../_lib/actions';
import { ActionsMenu } from './actions-menu';
import { CategoryDialog } from './category-dialog';
import { ServiceRows } from './service-rows';
import type { Category, ListContext } from '../_lib/types';
import { useMove } from '../_lib/use-move';

interface CategoryBlockProps extends ListContext {
  category: Category;
  index: number;
  count: number;
}

export function CategoryBlock({ category, index, count, ...shared }: CategoryBlockProps) {
  const { businessId, heading, announce } = shared;
  const { id, name, services } = category;
  const [open, setOpen] = useState<'rename' | 'delete'>();
  const { trigger, error, start } = useMove(
    { businessId, kind: 'service-categories', id, name, index, count },
    announce,
  );
  return (
    <Panel
      title={name}
      actions={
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
      }
    >
      {error && <Notice tone="error" title={error} />}
      {services.length > 0 ? (
        <ServiceRows {...shared} services={services} />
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
    </Panel>
  );
}
