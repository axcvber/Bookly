'use client';

import {
  CheckCheckIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  UserXIcon,
  type LucideIcon,
} from 'lucide-react';
import { staffClasses, type StaffColor } from '@/components/calendar/staff-colors';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { blockHeight, PIXELS_PER_MINUTE } from '@/components/calendar/calendar-layout';
import { cn } from '@/lib/cn';

export type AppointmentStatus = 'held' | 'confirmed' | 'completed' | 'no_show' | 'cancelled';

export const statuses: Record<AppointmentStatus, { label: string; icon: LucideIcon }> = {
  held: { label: 'Held', icon: ClockIcon },
  confirmed: { label: 'Confirmed', icon: CircleCheckIcon },
  completed: { label: 'Completed', icon: CheckCheckIcon },
  no_show: { label: 'No-show', icon: UserXIcon },
  cancelled: { label: 'Cancelled', icon: CircleXIcon },
};

interface AppointmentBlockProps {
  /** For example "11:30–12:15" */
  time: string;
  customer: string;
  service: string;
  status: Exclude<AppointmentStatus, 'cancelled'>;
  /** For example "Held, 8 min". Default: the name of the status. */
  statusLabel?: string | undefined;
  color: StaffColor;
  minutes: number;
  bufferBeforeMinutes?: number | undefined;
  bufferMinutes?: number | undefined;
  isSelected?: boolean;
  onSelect?: () => void;
}

/** Its height follows the real duration. Blocks up to 45 minutes show less. */
export function AppointmentBlock({
  time,
  customer,
  service,
  status,
  statusLabel,
  color,
  minutes,
  bufferBeforeMinutes = 0,
  bufferMinutes = 0,
  isSelected = false,
  onSelect,
}: AppointmentBlockProps) {
  const { icon: Icon, label: defaultLabel } = statuses[status];
  const label = statusLabel ?? defaultLabel;
  const isShort = minutes <= 45;
  const isOneLine = minutes < 30;
  // Confirmed and completed are common, so they are only an icon. The others
  // need attention and are written out when there is room.
  const isWritten = !isShort && (status === 'held' || status === 'no_show');
  const { block, faded } = staffClasses[color];
  const tone = status === 'no_show' && !isSelected && 'text-error';

  return (
    // White below, so that hour lines do not shine through a faded block.
    <div className="rounded-tile bg-surface-container-lowest">
      <Buffer minutes={bufferBeforeMinutes} isSelected={isSelected} className="rounded-t-tile" />
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-pressed={isSelected}
              onClick={onSelect}
              style={{
                height: bufferMinutes > 0 ? minutes * PIXELS_PER_MINUTE : blockHeight(minutes),
              }}
            />
          }
          className={cn(
            'relative flex w-full cursor-pointer gap-1 overflow-hidden rounded-tile text-left transition-colors duration-150 ease-enter',
            'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
            isOneLine
              ? 'items-center rounded-sm px-2'
              : // 30 minutes have room for two lines, but only with less space around them.
                cn('px-2', isShort ? 'py-1.5' : 'py-2'),
            bufferBeforeMinutes > 0 && 'rounded-t-none',
            bufferMinutes > 0 && 'rounded-b-none',
            status === 'completed' ? faded : block,
            isSelected && 'bg-primary text-on-primary focus-visible:outline-on-primary',
          )}
        >
          {isOneLine ? (
            <>
              <span className="sr-only">{time} </span>
              <span className="min-w-0 flex-1 truncate text-label-md">{customer}</span>
            </>
          ) : (
            // Wraps into a hidden second column, so a line that does not fit
            // disappears as a whole instead of being cut in half.
            <span className="flex h-full min-w-0 flex-1 flex-col flex-wrap overflow-hidden *:w-full">
              <span className="pr-6 text-label-md tabular-nums">{time}</span>
              <span
                className={cn(
                  'text-body-strong',
                  minutes <= 30 ? 'truncate' : 'line-clamp-2 wrap-anywhere',
                )}
              >
                {customer}
              </span>
              {/* Before the service, because the last line is the first to go. */}
              {isWritten && (
                <span className={cn('flex items-center gap-1 text-label-md tabular-nums', tone)}>
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {label}
                </span>
              )}
              {!isShort && <span className="text-label-md wrap-anywhere">{service}</span>}
            </span>
          )}
          {/* Screen readers always get everything, also what has no room. */}
          {isShort && <span className="sr-only"> {service}</span>}
          {!isWritten && (
            <>
              <Icon
                className={cn('size-4.5 shrink-0', !isOneLine && 'absolute top-2 right-2', tone)}
                aria-hidden
              />
              <span className="sr-only"> {label}</span>
            </>
          )}
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <Buffer minutes={bufferMinutes} isSelected={isSelected} className="rounded-b-tile" isLast />
    </div>
  );
}

interface BufferProps {
  minutes: number;
  isSelected: boolean;
  className: string;
  /** At the end of the block. */
  isLast?: boolean;
}

function Buffer({ minutes, isSelected, className, isLast = false }: BufferProps) {
  if (minutes <= 0) return null;
  return (
    <div
      style={{ height: isLast ? blockHeight(minutes) : minutes * PIXELS_PER_MINUTE }}
      className={cn(
        'flex items-center overflow-hidden px-2 text-label-md tabular-nums',
        isSelected
          ? 'bg-primary-tint text-on-primary-tint'
          : 'bg-surface-container-low text-on-surface-variant',
        className,
      )}
    >
      {minutes >= 10 && `${minutes} min buffer`}
    </div>
  );
}

/** For what did not take place, for example "2 cancelled" */
export function goneLabel(all: AppointmentStatus[]): string {
  const [first = 'cancelled'] = all;
  if (all.length === 1) return statuses[first].label;
  if (all.some((status) => status !== first)) return `${all.length} cancelled or no-show`;
  return `${all.length} ${first === 'no_show' ? 'no-shows' : 'cancelled'}`;
}

interface CancelledBlockProps {
  /** For example "09:30–10:15" */
  time: string;
  /** Usually one. Cancelled appointments that overlap are shown together. */
  entries: { time: string; customer: string; service: string; status: AppointmentStatus }[];
  minutes: number;
  /** Something else happens at that time and needs the room: only an icon. */
  isNarrow?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}

export function CancelledBlock({
  time,
  entries,
  minutes,
  isNarrow = false,
  isSelected = false,
  onSelect,
}: CancelledBlockProps) {
  const label = goneLabel(entries.map(({ status }) => status));
  const Icon = entries.every(({ status }) => status === 'no_show') ? UserXIcon : CircleXIcon;
  const details = entries.map((e) => `${e.time}, ${e.customer}, ${e.service}`).join('; ');
  const names = entries.map(({ customer }) => customer).join(', ');
  const isOneLine = minutes < 30;
  const hasStatusLine = minutes >= 45;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-pressed={isSelected}
            aria-label={isNarrow ? `${label}: ${details}` : undefined}
            onClick={onSelect}
            style={{ height: blockHeight(minutes) }}
          />
        }
        className={cn(
          'relative flex w-full cursor-pointer overflow-hidden bg-surface-container-high text-left text-label-md text-on-surface-variant',
          'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
          isNarrow && 'flex-col items-center gap-0.5 rounded-sm pt-2',
          !isNarrow &&
            (isOneLine
              ? 'items-center gap-1 rounded-sm px-2'
              : cn('flex-col rounded-tile px-2', hasStatusLine ? 'py-2' : 'py-1.5')),
          isSelected && 'bg-primary text-on-primary focus-visible:outline-on-primary',
        )}
      >
        {isNarrow ? (
          <>
            <Icon className="size-4.5 shrink-0" />
            {entries.length > 1 && <span className="tabular-nums">{entries.length}</span>}
          </>
        ) : (
          <>
            {!isOneLine && <span className="pr-5 tabular-nums">{time}</span>}
            <span
              className={cn(
                'max-w-full truncate line-through',
                isOneLine ? 'min-w-0 flex-1' : 'text-body-strong',
              )}
            >
              {names}
            </span>
            {hasStatusLine ? (
              <span className="flex items-center gap-1">
                <Icon className="size-4 shrink-0" />
                {label}
              </span>
            ) : (
              <Icon className={cn('size-4.5 shrink-0', !isOneLine && 'absolute top-2 right-2')} />
            )}
            {/* Screen readers always get everything, also what has no room. */}
            <span className="sr-only">
              {!hasStatusLine && ` ${label}`}{' '}
              {isOneLine || entries.length > 1 ? details : entries[0]?.service}
            </span>
          </>
        )}
      </TooltipTrigger>
      <TooltipContent>{`${label}: ${details}`}</TooltipContent>
    </Tooltip>
  );
}
