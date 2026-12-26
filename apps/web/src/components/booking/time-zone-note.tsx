'use client';

import { useSyncExternalStore } from 'react';
import { GlobeIcon } from 'lucide-react';
import { formatDate, formatTime } from '@/lib/format';

const never = () => () => undefined;

/** Only for visitors whose clock shows something else than the one of the business. */
export function TimeZoneNote(props: { timeZone: string; name: string; moment: string }) {
  const { timeZone, name, moment } = props;
  // The server cannot know it.
  const own = useSyncExternalStore(
    never,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => timeZone,
  );
  const show = (zone: string) =>
    formatDate(moment, zone, 'en-GB') + formatTime(new Date(moment), zone, 'en-GB');
  if (show(own) === show(timeZone)) return null;
  return (
    <p className="flex items-center gap-gutter-sm text-label-md text-on-surface-variant">
      <GlobeIcon className="size-5 shrink-0" aria-hidden />
      All times are local at {name} ({timeZone.replaceAll('_', ' ')}), not where you are.
    </p>
  );
}
