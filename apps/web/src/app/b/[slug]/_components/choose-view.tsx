'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { BookingPageResponse } from '@bookly/shared';
import { CalendarXIcon } from 'lucide-react';
import { BookingBar } from '@/components/booking/booking-bar';
import { ChoiceGroup } from '@/components/booking/choice-group';
import { DaySelector } from '@/components/booking/day-selector';
import { ServiceTile } from '@/components/booking/service-tile';
import { StaffOption } from '@/components/booking/staff-option';
import { timeGrid, TimeTile } from '@/components/booking/time-tile';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { formatDay, formatDuration, formatPrice, formatTime } from '@/lib/format';
import { groupByDate, mondayOf, nearestTimes, partsOfDay } from '../_lib/times';
import { useTimes } from '../_lib/use-times';
import { onlyStaff, type Choice } from './booking';
import { Summary } from './summary';
import { TimeZoneNote } from './time-zone-note';

const LOCALE = 'en-GB';
const ANYONE = 'anyone';

interface ChooseViewProps {
  business: BookingPageResponse;
  choice: Choice;
  onChange: (choice: Choice) => void;
  /** The time that someone else just got */
  taken: string | undefined;
  heading: RefObject<HTMLHeadingElement | null>;
  onContinue: () => void;
}

export function ChooseView(props: ChooseViewProps) {
  const { business, choice, onChange, taken, heading, onContinue } = props;
  const { services, timezone, today, currency } = business;
  const service = services.find(({ id }) => id === choice.serviceId);
  const staff = business.staff.filter(({ id }) => service?.staffIds.includes(id));

  // Until someone looks at another week, it is the first one with free times. After the
  // form, it is the one from before.
  const [start] = useState(choice.startsAt ?? taken);
  const startDay = start ? dayOf(start, timezone) : null;
  const [week, setWeek] = useState(startDay && mondayOf(startDay));
  const [day, setDay] = useState(startDay);
  const query = { slug: business.slug, serviceId: choice.serviceId, staffId: choice.staffId };
  const first = useTimes({ ...query, week: mondayOf(today) });
  const nextDate = first.data?.nextDate;
  const shownWeek = week ?? mondayOf(nextDate ?? today);
  const times = useTimes({ ...query, week: shownWeek });

  // The last times stay until the new ones are there, so that nothing jumps.
  const isOld = times.isPlaceholderData || (week === null && first.isPlaceholderData);
  const byDate = times.data && groupByDate(times.data.times, timezone);
  const chosenDay = choice.startsAt ? dayOf(choice.startsAt, timezone) : day;
  const loadedDays = byDate && [...byDate.keys()];
  const isOtherWeek = isOld && !loadedDays?.some((date) => mondayOf(date) === shownWeek);
  const freeDays = isOtherWeek ? undefined : loadedDays;
  const shownDay =
    chosenDay && mondayOf(chosenDay) === shownWeek ? chosenDay : (freeDays?.[0] ?? null);
  const dayTimes =
    (shownDay && byDate?.get(shownDay)) ||
    (isOld && loadedDays && byDate.get(loadedDays[0] ?? '')) ||
    [];
  // It can be gone after the times were loaded again.
  const isGone = Boolean(
    choice.startsAt && times.data && !isOld && !times.data.times.includes(choice.startsAt),
  );
  const startsAt = isGone ? null : choice.startsAt;

  const continueButton = useRef<HTMLButtonElement>(null);
  const isButtonVisible = useIsVisible(continueButton, Boolean(service));
  const choose = (time: string) => {
    onChange({ ...choice, startsAt: time });
    setWeek(mondayOf(dayOf(time, timezone)));
  };
  const show = (next: { week: string; day: string | null }) => {
    setWeek(next.week);
    setDay(next.day);
    if (choice.startsAt) onChange({ ...choice, startsAt: null });
  };
  const near =
    taken && times.data && !times.isFetching ? nearestTimes(times.data.times, taken) : [];

  return (
    <div
      data-view
      className="grid scroll-mt-section items-start gap-section lg:grid-cols-[1fr_380px]"
    >
      {/* Fields that get the focus stay clear of the floating bar. */}
      <div className="flex min-w-0 flex-col gap-section max-lg:[&_button]:scroll-mb-28 max-lg:[&_input]:scroll-mb-28">
        {taken && (
          <Notice
            tone="error"
            title="This time was just taken"
            action={
              near.length > 0 && (
                <div className="flex flex-wrap gap-gutter-sm">
                  {near.map((time) => (
                    <Button key={time} variant="surface" onClick={() => choose(time)}>
                      {describe(time, taken, business)}
                    </Button>
                  ))}
                </div>
              )
            }
          >
            {near.length > 0
              ? 'These free times are the closest. You can also choose another one below.'
              : 'Choose another one below.'}
          </Notice>
        )}
        <Section title="Choose a service" headingRef={heading}>
          <ServiceChoice
            {...{ business }}
            value={choice.serviceId}
            onChange={(serviceId) => {
              const next = services.find(({ id }) => id === serviceId);
              const keepsStaff = choice.staffId && next?.staffIds.includes(choice.staffId);
              const staffId = keepsStaff ? choice.staffId : onlyStaff(next);
              onChange({ serviceId, staffId, startsAt: null });
              setWeek(null);
              setDay(null);
            }}
          />
        </Section>
        {service && staff.length > 1 && (
          <Section title="Who would you like?">
            <ChoiceGroup
              label="Staff"
              value={choice.staffId ?? ANYONE}
              onValueChange={(value) => {
                const staffId = value === ANYONE ? null : value;
                // The week and day stay, to compare people.
                onChange({ ...choice, staffId, startsAt: null });
              }}
              className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-4 sm:gap-gutter-md"
            >
              <StaffOption value={ANYONE} name="Anyone available" isAnyone />
              {staff.map(({ id, name, photoUrl }) => (
                <StaffOption
                  key={id}
                  value={id}
                  name={name}
                  {...(photoUrl && { photo: photoUrl })}
                />
              ))}
            </ChoiceGroup>
          </Section>
        )}
        {service && (
          <Section title="Pick a time">
            <DaySelector
              {...{ today, freeDays }}
              week={shownWeek}
              lastDay={business.lastDay}
              day={shownDay}
              onWeekChange={(monday) => show({ week: monday, day: null })}
              onDayChange={(date) => show({ week: shownWeek, day: date })}
              onPick={(date) => show({ week: mondayOf(date), day: date })}
            />
            <TimeZoneNote
              timeZone={timezone}
              name={business.name}
              moment={`${shownDay ?? shownWeek}T12:00:00Z`}
            />
            <p role="status" className="sr-only">
              {announce({
                isPending: times.isPending || isOld,
                isGone,
                count: dayTimes.length,
                shownDay,
                today,
              })}
            </p>
            {times.isError ? (
              <Notice
                tone="error"
                title="The free times could not be loaded"
                action={
                  <Button variant="surface" onClick={() => void times.refetch()}>
                    Try again
                  </Button>
                }
              />
            ) : times.isPending || (isOld && dayTimes.length === 0) ? (
              <div className={timeGrid} data-testid="loading-times">
                {[1, 2, 3, 4, 5, 6].map((item) => (
                  <Skeleton key={item} className="h-control-height" />
                ))}
              </div>
            ) : dayTimes.length > 0 ? (
              <ChoiceGroup
                label="Time"
                value={startsAt}
                onValueChange={choose}
                isInert={isOld}
                // Later than most answers, so that it does not flicker.
                className={cn(
                  'flex flex-col gap-gutter-lg transition-opacity duration-150',
                  isOld && 'opacity-50 delay-200',
                )}
              >
                {partsOfDay(dayTimes, timezone).map((part) => (
                  <div key={part.name} className="flex flex-col gap-gutter-sm">
                    <p className="text-label-md text-on-surface-variant">{part.name}</p>
                    <div className={timeGrid}>
                      {part.times.map((time) => (
                        <TimeTile
                          key={time}
                          value={time}
                          time={formatTime(new Date(time), timezone, LOCALE)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </ChoiceGroup>
            ) : (
              <NoTimes
                day={freeDays?.length ? shownDay : null}
                {...{ today }}
                nextDate={times.data.nextDate}
                onNext={(date) => show({ week: mondayOf(date), day: date })}
              />
            )}
          </Section>
        )}
      </div>
      {service && (
        <div className="lg:sticky lg:top-section">
          <Summary
            {...{ business, service, startsAt }}
            staff={staff.find(({ id }) => id === choice.staffId)}
          >
            <Button
              ref={continueButton}
              className="w-full"
              disabled={!startsAt}
              onClick={onContinue}
            >
              Continue
            </Button>
          </Summary>
        </div>
      )}
      {service && startsAt && !isButtonVisible && (
        <BookingBar
          time={`${formatDay(dayOf(startsAt, timezone), today, LOCALE)}, ${formatTime(new Date(startsAt), timezone, LOCALE)}`}
          price={formatPrice(service.priceMinor, currency, LOCALE)}
          onContinue={onContinue}
        />
      )}
    </div>
  );
}

const dayOf = (time: string, timeZone: string) =>
  [...groupByDate([time], timeZone).keys()][0] ?? '';

/** Only the time, and also the day if it is another one than the one that was wanted. */
function describe(time: string, wanted: string, { timezone, today }: BookingPageResponse): string {
  const clock = formatTime(new Date(time), timezone, LOCALE);
  const day = dayOf(time, timezone);
  return day === dayOf(wanted, timezone) ? clock : `${formatDay(day, today, LOCALE)}, ${clock}`;
}

interface Loaded {
  isPending: boolean;
  isGone: boolean;
  count: number;
  shownDay: string | null;
  today: string;
}

function announce({ isPending, isGone, count, shownDay, today }: Loaded): string {
  if (isPending) return 'Loading free times';
  if (isGone) return 'The time you chose is no longer free';
  if (!shownDay || count === 0) return 'No free times';
  return `${count} free ${count === 1 ? 'time' : 'times'} on ${formatDay(shownDay, today, LOCALE)}`;
}

interface SectionProps {
  title: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}

function Section({ title, headingRef, children }: SectionProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-gutter-md">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-headline-md outline-none lg:text-headline-lg"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function ServiceChoice(props: {
  business: BookingPageResponse;
  value: string | null;
  onChange: (id: string) => void;
}) {
  const { services, categories, currency } = props.business;
  const others = services.filter(({ categoryId }) => categoryId === null);
  const groups = [
    ...categories.map(({ id, name }) => ({
      name,
      items: services.filter(({ categoryId }) => categoryId === id),
    })),
    ...(others.length > 0 ? [{ name: 'Other services', items: others }] : []),
  ];
  return (
    <ChoiceGroup
      label="Service"
      value={props.value}
      onValueChange={props.onChange}
      className="flex flex-col gap-gutter-lg"
    >
      {groups.map(({ name, items }) => (
        <div key={name} className="flex flex-col gap-gutter-sm sm:gap-gutter-md">
          {groups.length > 1 && (
            <h3 className="text-body-strong wrap-anywhere text-on-surface-variant">{name}</h3>
          )}
          {items.map((service) => (
            <ServiceTile
              key={service.id}
              value={service.id}
              name={service.name}
              description={service.description}
              duration={formatDuration(service.durationMin)}
              price={formatPrice(service.priceMinor, currency, LOCALE)}
            />
          ))}
        </div>
      ))}
    </ChoiceGroup>
  );
}

interface NoTimesProps {
  /** Null when the whole week has none */
  day: string | null;
  today: string;
  nextDate: string | null;
  onNext: (date: string) => void;
}

function NoTimes({ day, today, nextDate, onNext }: NoTimesProps) {
  const title = day
    ? `No free times on ${formatDay(day, today, LOCALE)}`
    : 'No free times this week';
  return (
    <EmptyState
      icon={CalendarXIcon}
      title={title}
      action={
        nextDate && (
          <Button variant="secondary" onClick={() => onNext(nextDate)}>
            Go to {formatDay(nextDate, today, LOCALE)}
          </Button>
        )
      }
    >
      {day
        ? 'Choose another day of this week.'
        : nextDate
          ? 'This is the next day with free times.'
          : 'There are no free times later either. Please contact the business.'}
    </EmptyState>
  );
}

/** Whether an element can be seen. True until the browser knows. */
function useIsVisible(element: RefObject<HTMLElement | null>, exists: boolean): boolean {
  const [isVisible, setIsVisible] = useState(true);
  useEffect(() => {
    if (!element.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      setIsVisible(entry?.isIntersecting ?? true),
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element, exists]);
  return isVisible;
}
