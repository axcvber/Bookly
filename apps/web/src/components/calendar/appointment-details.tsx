'use client';

import type { ReactNode } from 'react';
import { statuses, type AppointmentStatus } from '@/components/calendar/appointment-block';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/text-link';
import { cn, focusRing } from '@/lib/cn';

/** Everything is written on the server, which knows the time zone of the business. */
export interface AppointmentInfo {
  id: string;
  status: AppointmentStatus;
  staffId: string;
  serviceId: string;
  /** In UTC. */
  startsAt: string;
  /** For example "11:30–12:15" */
  time: string;
  /** For example "Tue 22 December" */
  day: string;
  /** For example "45 min + 15 min buffer" */
  length: string;
  customer: string;
  /** For the page about them. Null for people who may not open it, and once erased. */
  customerId: string | null;
  phone: string | null;
  /** Null as well for people who may not see it. */
  email: string | null;
  /** Also when the person who looks at it may not see the address. */
  hasEmail: boolean;
  service: string;
  price: string;
  /** The part of the price that was paid online. Null if nothing was. */
  paid: string | null;
  staff: string;
}

export const statusVariants = {
  held: 'neutral',
  confirmed: 'default',
  completed: 'neutral',
  no_show: 'destructive',
  cancelled: 'neutral',
} as const;

const contactLink = cn(
  'w-fit rounded-sm text-label-md text-on-surface-variant underline-offset-4 wrap-anywhere hover:underline',
  focusRing,
);

/** One appointment, for the side panel or a modal. */
export function AppointmentDetails({
  appointment,
  statusLabel,
}: {
  appointment: AppointmentInfo;
  /** For example "Held, 8 min". Default: the name of the status. */
  statusLabel?: string | undefined;
}) {
  const { status, time, day, length, customer, phone, email, service, price, paid, staff } =
    appointment;
  const { customerId } = appointment;
  const { icon: Icon, label } = statuses[status];
  const isGone = status === 'cancelled';
  return (
    <div className="flex flex-col gap-gutter-md">
      <Badge variant={statusVariants[status]}>
        <Icon aria-hidden />
        {statusLabel ?? label}
      </Badge>
      <div
        className={cn(
          'flex flex-col gap-1 rounded-tile p-gutter-lg',
          isGone ? 'bg-surface-container-high text-on-surface' : 'bg-primary text-on-primary',
        )}
      >
        <p className={cn('text-headline-lg tabular-nums', isGone && 'line-through')}>{time}</p>
        <p className="text-body-md">{day}</p>
        <p className="text-label-md tabular-nums">{length}</p>
      </div>
      <Box label="Customer">
        <p className="text-body-strong wrap-anywhere">{customer}</p>
        {phone && (
          <a href={`tel:${phone.replaceAll(/[^+\d]/g, '')}`} className={contactLink}>
            {phone}
          </a>
        )}
        {email && (
          <a href={`mailto:${email}`} className={contactLink}>
            {email}
          </a>
        )}
        {customerId && (
          <TextLink href={`/app/customers/${customerId}`} className="w-fit">
            See customer
          </TextLink>
        )}
      </Box>
      <Box label="Service">
        <div className="flex items-baseline justify-between gap-gutter-sm">
          <p className="min-w-0 text-body-strong wrap-anywhere">{service}</p>
          <p className="text-title-md tabular-nums">{price}</p>
        </div>
        <div className="flex items-baseline justify-between gap-gutter-sm text-label-md text-on-surface-variant">
          <p className="min-w-0 wrap-anywhere">With {staff}</p>
          {paid && (
            <p className="shrink-0 tabular-nums">
              {paid === price ? 'Paid online' : `${paid} paid online`}
            </p>
          )}
        </div>
      </Box>
    </div>
  );
}

function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-tile bg-surface-container-low p-gutter-md">
      <p className="text-label-md text-on-surface-variant">{label}</p>
      {children}
    </div>
  );
}
