import { Button } from '@/components/ui/button';

interface BookingBarProps {
  /** For example "Tue 22 December, 13:15" */
  time: string;
  /** For example "€85" */
  detail: string;
  onContinue: () => void;
}

/**
 * Floats at the bottom of a phone while the button of the summary is out of view.
 * Leave room for it at the end of the page.
 */
export function BookingBar({ time, detail, onContinue }: BookingBarProps) {
  return (
    <div
      role="group"
      aria-label="Your choice"
      className="fixed inset-x-gutter-md bottom-gutter-md z-30 flex items-center justify-between gap-gutter-md rounded-panel bg-surface-container-lowest p-gutter-md pl-panel-pad shadow-floating transition-[opacity,translate] duration-[220ms] ease-enter lg:hidden starting:translate-y-4 starting:opacity-0"
    >
      <div className="min-w-0 tabular-nums">
        <p className="text-body-strong">{time}</p>
        <p className="text-label-md text-on-surface-variant">{detail}</p>
      </div>
      <Button onClick={onContinue}>Continue</Button>
    </div>
  );
}
