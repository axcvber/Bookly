'use client';

import { useState } from 'react';
import { dateIn, minuteIn, type BookingChoicesResponse } from '@bookly/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ChoiceGroup } from '@/components/booking/choice-group';
import { timeGrid, TimeTile } from '@/components/booking/time-tile';
import type { AppointmentInfo } from '@/components/calendar/appointment-details';
import { toTime } from '@/components/schedule/day-hours';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { Modal, ModalForm, ModalHeader, type ModalControl } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { TimeInput } from '@/components/ui/time-input';
import { useSaveAction } from '@/hooks/use-save-action';
import { timesKey, useTimes } from '@/hooks/use-times';
import { mondayOf } from '@/lib/booking/times';
import { cn, focusRing } from '@/lib/cn';
import { formatDuration, formatPrice } from '@/lib/format';
import { bookByHand, moveByHand, type AppointmentState } from '../_lib/appointment-actions';
import { CustomerFields, customersKey } from './customer-fields';
import { useOutsideQuestion } from './use-outside-question';

const LOCALE = 'en-GB';

export interface AppointmentPlace {
  id: string;
  date: string;
  staffId: string;
}

interface FormProps {
  businessId: string;
  timezone: string;
  today: string;
  choices: BookingChoicesResponse;
  /** What it starts with. */
  date: string;
  staffId: string | undefined;
  /** The appointment that moves. Missing for a new one. */
  moving?: AppointmentInfo;
  onSaved: (place: AppointmentPlace) => void;
}

export function AppointmentDialog({
  open,
  onOpenChange,
  returnFocusTo,
  ...form
}: ModalControl & FormProps) {
  return (
    <Modal {...{ open, onOpenChange, returnFocusTo }} className="sm:max-w-lg">
      <AppointmentForm
        {...form}
        onSaved={(place) => {
          onOpenChange(false);
          form.onSaved(place);
        }}
      />
    </Modal>
  );
}

function AppointmentForm({ businessId, timezone, today, choices, moving, ...props }: FormProps) {
  const queries = useQueryClient();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const offeredBy = (staffId: string | undefined) =>
    choices.services.find(({ staffIds }) => staffId && staffIds.includes(staffId));
  const [serviceId, setServiceId] = useState(
    () => moving?.serviceId ?? (offeredBy(props.staffId) ?? choices.services[0])?.id ?? '',
  );
  const service = choices.services.find(({ id }) => id === serviceId);
  // Whoever has it now can keep it, also when they do not offer the service any more.
  const staff = choices.staff.filter(
    ({ id }) => service?.staffIds.includes(id) || id === moving?.staffId,
  );
  const [wanted, setWanted] = useState(moving?.staffId ?? props.staffId);
  const staffId = staff.find(({ id }) => id === wanted)?.id ?? staff[0]?.id ?? '';
  const start = moving && new Date(moving.startsAt);
  const [date, setDate] = useState(() => {
    const first = start ? dateIn(timezone, start) : props.date;
    return first < today ? today : first;
  });
  const [time, setTime] = useState('');

  const times = useTimes(
    {
      path: '/app/calendar/times',
      query: staffId
        ? {
            ...{ businessId, staffId },
            ...(moving ? { appointmentId: moving.id } : { serviceId }),
          }
        : null,
    },
    mondayOf(date),
  );
  const isOld = times.isPlaceholderData;
  const free = (times.data?.times ?? [])
    .map((moment) => new Date(moment))
    .filter((moment) => dateIn(timezone, moment) === date)
    // Where it is now does not move it.
    .filter((moment) => staffId !== moving?.staffId || moment.getTime() !== start?.getTime())
    .map((moment) => toTime(minuteIn(timezone, moment)));

  const { dialog, check } = useOutsideQuestion(moving ? 'Move anyway' : 'Book anyway');
  const [state, action, isPending] = useSaveAction<AppointmentState>(
    async (before, form) => {
      const result = await check((isAccepted) => {
        if (isAccepted) form.set('isOutsideAccepted', 'yes');
        return moving ? moveByHand(before, form) : bookByHand(before, form);
      });
      // Someone can have booked in the meantime.
      void queries.invalidateQueries({ queryKey: [timesKey] });
      void queries.invalidateQueries({ queryKey: [customersKey] });
      return result;
    },
    ({ id }) => {
      if (id) props.onSaved({ id, date, staffId });
    },
  );

  return (
    <>
      <ModalHeader
        title={moving ? 'Move appointment' : 'New appointment'}
        description={
          moving &&
          `${moving.service} for ${moving.customer}. Until now: ${moving.day}, ${moving.time}, with ${moving.staff}.`
        }
      />
      <ModalForm
        {...{ state, action, isPending }}
        submitLabel={moving ? 'Move appointment' : 'Book appointment'}
        pendingLabel={moving ? 'Moving…' : 'Booking…'}
        hidden={{
          ...{ businessId, appointmentId: moving?.id ?? '', idempotencyKey },
          ...{ priceMinor: String(service?.priceMinor ?? ''), currency: choices.currency },
        }}
      >
        {!moving && (
          <Field label="Service" error={state.fields?.['serviceId']}>
            {(control) => (
              <Select
                {...control}
                name="serviceId"
                value={serviceId}
                onChange={(event) => setServiceId(event.target.value)}
              >
                {choices.services.map(({ id, name, durationMin, priceMinor }) => (
                  <option key={id} value={id}>
                    {[
                      name,
                      formatDuration(durationMin),
                      formatPrice(priceMinor, choices.currency, LOCALE),
                    ].join(' · ')}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <div className="grid gap-gutter-lg sm:grid-cols-2">
          <Field label="With" error={state.fields?.['staffId']}>
            {(control) => (
              <Select
                {...control}
                name="staffId"
                value={staffId}
                onChange={(event) => setWanted(event.target.value)}
              >
                {staff.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Day" error={state.fields?.['date']}>
            {(control) => (
              <DatePicker
                {...{ ...control, today }}
                label="Day"
                name="date"
                min={today}
                value={date}
                onChange={setDate}
              />
            )}
          </Field>
        </div>
        <div className="flex flex-col gap-gutter-sm">
          <p className="text-label-md">Free times</p>
          {times.isError ? (
            <p className="text-body-md text-on-surface-variant">
              They could not be loaded. You can still enter a time below.
            </p>
          ) : free.length > 0 ? (
            <ChoiceGroup
              label="Free times"
              value={time}
              onValueChange={setTime}
              isInert={isOld}
              // Room for the focus ring, which the scroll area would cut off.
              className={cn(
                timeGrid,
                '-m-1 max-h-48 overflow-y-auto rounded-tile p-1 transition-opacity duration-150 [&_label]:bg-surface-container [&_label:has(:checked)]:bg-primary',
                focusRing,
                isOld && 'opacity-50 delay-200',
              )}
            >
              {free.map((value) => (
                <TimeTile key={value} value={value} time={value} />
              ))}
            </ChoiceGroup>
          ) : (
            <p className="text-body-md text-on-surface-variant">
              {times.isPending || isOld ? 'Loading…' : 'None on this day.'}
            </p>
          )}
        </div>
        <Field
          label="Time"
          description="You can also enter any other time."
          error={state.fields?.['time']}
        >
          {(control) => (
            <TimeInput
              {...control}
              name="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="h-control-height w-full px-4 xl:text-body-md"
            />
          )}
        </Field>
        {!moving && <CustomerFields businessId={businessId} fields={state.fields} />}
      </ModalForm>
      {dialog}
    </>
  );
}
