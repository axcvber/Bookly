'use client';

import { useState } from 'react';
import {
  keepPreviousData,
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
} from '@tanstack/react-query';
import { PageHeading } from '@/components/dashboard/page-heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ListRow } from '@/components/ui/list-row';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { TextLink } from '@/components/ui/text-link';
import { useSettled } from '@/hooks/use-settled';
import { cn } from '@/lib/cn';
import { findCustomerPage } from '../_lib/actions';
import type { CustomerItem, CustomerPage } from '../_lib/types';

interface CustomerListProps {
  businessId: string;
  /** Without a search, from the server. */
  first: CustomerPage;
}

export function CustomerList(props: CustomerListProps) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <CustomerSearch {...props} />
    </QueryClientProvider>
  );
}

function CustomerSearch({ businessId, first }: CustomerListProps) {
  const [text, setText] = useState('');
  const query = useSettled(text.trim());
  const list = useInfiniteQuery({
    queryKey: ['customers', businessId, query],
    queryFn: ({ pageParam }) => findCustomerPage(businessId, query, pageParam),
    initialPageParam: 0,
    getNextPageParam: ({ hasMore }: CustomerPage, pages) =>
      hasMore ? pages.reduce((sum, page) => sum + page.customers.length, 0) : undefined,
    placeholderData: keepPreviousData,
    // Next.js keeps this page in memory, so it loads again whenever someone comes back:
    // a customer can have another name by then, or be gone.
    staleTime: 0,
    ...(query === '' && { initialData: { pages: [first], pageParams: [0] } }),
  });
  const { refetch } = list;
  const customers = list.data?.pages.flatMap((page) => page.customers) ?? [];
  const isOld = list.isPlaceholderData;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeading>Customers</PageHeading>
      <Panel title="All customers" showTitle={false}>
        <Field label="Search" className="sm:max-w-96">
          {(control) => (
            <Input
              {...control}
              type="search"
              placeholder="Name, phone or email"
              autoComplete="off"
              maxLength={100}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          )}
        </Field>
        <p role="status" className="sr-only">
          {query && !isOld && !list.isPending && foundText(customers.length, list.hasNextPage)}
        </p>
        {list.isError && (
          <Notice
            tone="error"
            title="The customers could not be loaded"
            action={
              <Button variant="surface" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          />
        )}
        {customers.length > 0 ? (
          <ul
            className={cn(
              'flex flex-col gap-gutter-sm transition-opacity duration-150',
              isOld && 'opacity-50 delay-200',
            )}
          >
            {customers.map((customer) => (
              <CustomerRow key={customer.id} customer={customer} />
            ))}
          </ul>
        ) : (
          !list.isError && (
            <p className="text-body-md text-on-surface-variant">
              {list.isPending || isOld ? 'Loading…' : 'Nobody has this name, phone or email.'}
            </p>
          )
        )}
        {list.hasNextPage && !isOld && (
          <Button
            variant="neutral"
            className="self-center"
            pendingLabel={list.isFetchingNextPage && 'Loading…'}
            onClick={() => void list.fetchNextPage()}
          >
            Show more
          </Button>
        )}
      </Panel>
    </div>
  );
}

const foundText = (count: number, hasMore: boolean) =>
  count === 1 ? '1 customer found' : `${count}${hasMore ? ' or more' : ''} customers found`;

function CustomerRow({ customer }: { customer: CustomerItem }) {
  const { id, name, contact, visit, noShows } = customer;
  return (
    <ListRow>
      <div className="min-w-40 flex-1">
        <p className="wrap-anywhere">
          <TextLink href={`/app/customers/${id}`} className="text-body-strong text-on-surface">
            {name}
          </TextLink>
        </p>
        <p className="text-label-md wrap-anywhere text-on-surface-variant">{contact}</p>
      </div>
      <div className="flex flex-wrap items-center gap-gutter-sm">
        {noShows > 0 && (
          <Badge variant="destructive">
            {noShows} {noShows === 1 ? 'no-show' : 'no-shows'}
          </Badge>
        )}
        <p className="text-label-md tabular-nums">{visit}</p>
      </div>
    </ListRow>
  );
}
