import type { Shift } from '@bookly/shared';
import { cn } from '@/lib/cn';
import { formatDuration } from '@/lib/format';
import { toTime } from './day-hours';

const percent = (minutes: number, { startMin, endMin }: Shift) =>
  `${(minutes / (endMin - startMin)) * 100}%`;

/** Every full hour in between, with both ends. */
const hoursOf = ({ startMin, endMin }: Shift) =>
  Array.from({ length: (endMin - startMin) / 60 + 1 }, (_, index) => startMin + index * 60);

/** The hours above a list of timelines. Has to be as wide as they are. */
export function HourScale({ window }: { window: Shift }) {
  const hours = hoursOf(window);
  const count = hours.length - 1;
  // At most 8, so that they fit next to each other on a phone. Best with both ends.
  const fitting = [1, 2, 3, 4].filter((step) => count / step <= 7);
  const step = fitting.find((step) => count % step === 0) ?? fitting[0] ?? 4;
  return (
    <div className="relative h-5 text-label-md text-on-surface-variant tabular-nums" aria-hidden>
      {hours
        .filter((_, index) => index % step === 0)
        .map((hour) => (
          <span
            key={hour}
            className="absolute -translate-x-1/2"
            style={{ left: percent(hour - window.startMin, window) }}
          >
            {toTime(hour).slice(0, 2)}
            <span className="max-sm:hidden">:00</span>
          </span>
        ))}
    </div>
  );
}

interface DayTimelineProps {
  shifts: Shift[];
  /** From where to where it goes, in full hours. */
  window: Shift;
  isWrong?: boolean;
}

/** Draws when someone works and for how long. The times are always written next to it. */
export function DayTimeline({ shifts, window, isWrong = false }: DayTimelineProps) {
  return (
    <div
      className="relative h-9 w-full overflow-hidden rounded-sm bg-surface-container-high"
      aria-hidden
    >
      {hoursOf(window)
        .slice(1, -1)
        .map((hour) => (
          <div
            key={hour}
            className="absolute inset-y-0 w-px bg-surface-container-lowest"
            style={{ left: percent(hour - window.startMin, window) }}
          />
        ))}
      {shifts.map(({ startMin, endMin }) => {
        const length = formatDuration(endMin - startMin);
        return (
          <div
            key={startMin}
            className={cn(
              '@container absolute inset-y-0 flex items-center justify-center rounded-sm text-label-md whitespace-nowrap tabular-nums',
              isWrong ? 'bg-error text-on-error' : 'bg-primary text-on-primary',
            )}
            style={{
              left: percent(startMin - window.startMin, window),
              width: percent(endMin - startMin, window),
            }}
          >
            {/* Only where it fits. */}
            <span
              className={cn(
                'hidden',
                length.length <= 4 ? '@min-[2rem]:inline' : '@min-[4.25rem]:inline',
              )}
            >
              {length}
            </span>
          </div>
        );
      })}
    </div>
  );
}
