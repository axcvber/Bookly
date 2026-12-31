'use client';

import { useRef, useState } from 'react';
import { FolderPlusIcon, PlusIcon, ScissorsIcon } from 'lucide-react';
import { actionsId } from '@/components/dashboard/actions-menu';
import { ArchivedList } from '@/components/dashboard/archived-list';
import { PageHeading } from '@/components/dashboard/page-heading';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Panel } from '@/components/ui/panel';
import { restoreService, type Kind } from '../_lib/actions';
import { CategoryBlock } from './category-block';
import { CategoryDialog } from './category-dialog';
import { ServiceDialog } from './service-dialog';
import { ServiceRows } from './service-rows';
import type { Category, PaymentSetup, Service, StaffChoice } from '../_lib/types';

interface ServiceListProps {
  businessId: string;
  currency: string;
  paymentSetup: PaymentSetup;
  categories: Category[];
  /** Without a category */
  others: Service[];
  archived: Service[];
  /** Who can offer a service */
  staff: StaffChoice[];
}

/** On a phone, both fit next to each other. */
const topButton = 'max-sm:grow max-sm:px-3';

export function ServiceList({
  businessId,
  currency,
  paymentSetup,
  categories,
  others,
  archived,
  staff,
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
        <Panel
          title={categories.length > 0 ? 'Other services' : 'All services'}
          showTitle={categories.length > 0}
        >
          <ServiceRows {...shared} services={others} />
        </Panel>
      )}
      <ArchivedList
        title="Archived services"
        items={archived.map(({ id, name, time, price }) => ({
          ...{ id, name },
          detail: `${time} · ${price}`,
        }))}
        onRestore={(id) => restoreService(businessId, id)}
        heading={heading}
        announce={setMessage}
      />
      <ServiceDialog
        {...{ businessId, currency, paymentSetup, categories, staff }}
        open={adding === 'services'}
        onOpenChange={(open) => setAdding(open ? 'services' : undefined)}
        returnFocusTo={() => addService.current}
      />
      {editing && (
        <ServiceDialog
          {...{ businessId, currency, paymentSetup, categories, staff }}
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
