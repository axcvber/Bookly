import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';

interface BookingSummaryProps {
  /** For example "13:15–14:00". Left out until one is chosen. */
  time?: string | undefined;
  day?: string | undefined;
  service: string;
  /** Left out for "anyone available". Null while someone still has to be chosen. */
  staff?: { name: string; photo?: string | undefined } | null | undefined;
  /** Left out for what was cancelled. */
  total?: { label: string; amount: string };
  /** What is paid now and later. */
  lines?: { label: string; amount: string }[];
  /** For example the cancellation rule */
  note?: string;
  /** The button */
  children?: ReactNode;
}

export function BookingSummary(props: BookingSummaryProps) {
  const { time, day, service, staff, total, lines = [], note, children } = props;
  return (
    <section
      aria-label="Booking summary"
      className="overflow-hidden rounded-panel bg-surface-container-lowest"
    >
      <div className="flex flex-col gap-gutter-md bg-primary p-panel-pad text-on-primary">
        <p className="text-display-lg tabular-nums">{time ?? 'Pick a time'}</p>
        <div className="flex flex-col gap-1">
          {day && <p className="text-body-strong">{day}</p>}
          <p className="text-headline-md wrap-anywhere">{service}</p>
        </div>
        {staff ? (
          <div className="flex items-center gap-gutter-md pt-1">
            <Avatar name={staff.name} src={staff.photo} />
            <p className="text-body-strong wrap-anywhere">{staff.name}</p>
          </div>
        ) : (
          staff === undefined && <p className="text-body-strong">With anyone available</p>
        )}
      </div>
      <div className="flex flex-col gap-gutter-lg p-panel-pad">
        {total && (
          <dl className="flex flex-col gap-1.5 tabular-nums">
            <div className="flex justify-between gap-gutter-lg text-title-md">
              <dt>{total.label}</dt>
              <dd>{total.amount}</dd>
            </div>
            {lines.map(({ label, amount }) => (
              <div
                key={label}
                className="flex justify-between gap-gutter-lg text-body-md text-on-surface-variant"
              >
                <dt>{label}</dt>
                <dd>{amount}</dd>
              </div>
            ))}
          </dl>
        )}
        {note && <p className="text-label-md text-on-surface-variant">{note}</p>}
        {children}
      </div>
    </section>
  );
}
