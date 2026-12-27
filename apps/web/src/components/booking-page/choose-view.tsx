'use client';

import { useRef, type RefObject } from 'react';
import type { BookingPageResponse } from '@bookly/shared';
import { BookingBar } from '@/components/booking/booking-bar';
import { ChoiceGroup } from '@/components/booking/choice-group';
import { Section } from '@/components/booking/section';
import { ServiceTile } from '@/components/booking/service-tile';
import { StaffChoice } from '@/components/booking/staff-choice';
import { TakenNotice, TimePicker } from '@/components/booking/time-picker';
import { Button } from '@/components/ui/button';
import { useIsVisible } from '@/hooks/use-is-visible';
import { dayOf, useTimePicker } from '@/hooks/use-time-picker';
import { formatDay, formatDuration, formatPrice, formatTime } from '@/lib/format';
import { onlyStaff, type Choice } from './booking';
import { Summary } from './summary';

const LOCALE = 'en-GB';

interface ChooseViewProps {
  business: BookingPageResponse;
  choice: Choice;
  onChange: (choice: Choice) => void;
  /** The time that someone else just got */
  taken: string | undefined;
  heading: RefObject<HTMLHeadingElement | null>;
  onContinue: () => void;
  /** Where the browser loads free times */
  timesPath: string;
}

export function ChooseView(props: ChooseViewProps) {
  const { business, choice, onChange, taken, heading, onContinue, timesPath } = props;
  const { services, timezone, today, currency } = business;
  const service = services.find(({ id }) => id === choice.serviceId);
  const staff = business.staff.filter(({ id }) => service?.staffIds.includes(id));

  const picker = useTimePicker({
    source: {
      path: timesPath,
      query: choice.serviceId
        ? {
            serviceId: choice.serviceId,
            ...(choice.staffId && { staffId: choice.staffId }),
          }
        : null,
    },
    ...{ timezone, today, startsAt: choice.startsAt, taken },
    onChange: (startsAt) => onChange({ ...choice, startsAt }),
  });
  const { startsAt } = picker;

  const continueButton = useRef<HTMLButtonElement>(null);
  const isButtonVisible = useIsVisible(continueButton, Boolean(service));

  return (
    <div
      data-view
      className="grid scroll-mt-section items-start gap-section lg:grid-cols-[1fr_380px]"
    >
      {/* Fields that get the focus stay clear of the floating bar. */}
      <div className="flex min-w-0 flex-col gap-section max-lg:[&_button]:scroll-mb-28 max-lg:[&_input]:scroll-mb-28">
        {taken && <TakenNotice {...{ taken, business, picker }} />}
        <Section title="Choose a service" headingRef={heading}>
          <ServiceChoice
            {...{ business }}
            value={choice.serviceId}
            onChange={(serviceId) => {
              const next = services.find(({ id }) => id === serviceId);
              const keepsStaff = choice.staffId && next?.staffIds.includes(choice.staffId);
              const staffId = keepsStaff ? choice.staffId : onlyStaff(next);
              onChange({ serviceId, staffId, startsAt: null });
              picker.startOver();
            }}
          />
        </Section>
        {service && staff.length > 1 && (
          <Section title="Who would you like?">
            <StaffChoice
              {...{ staff }}
              hasAnyone
              value={choice.staffId}
              // The week and day stay, to compare people.
              onChange={(staffId) => onChange({ ...choice, staffId, startsAt: null })}
            />
          </Section>
        )}
        {service && (
          <Section title="Pick a time">
            <TimePicker {...{ business, picker }} />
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
          detail={formatPrice(service.priceMinor, currency, LOCALE)}
          onContinue={onContinue}
        />
      )}
    </div>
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
