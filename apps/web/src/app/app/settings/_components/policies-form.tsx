'use client';

import { useActionState, useId, useState } from 'react';
import { slotIntervals, type Policies } from '@bookly/shared';
import { cancellationText, writeLength } from '@/components/booking/policy-text';
import { toTime } from '@/components/schedule/day-hours';
import { Field } from '@/components/ui/field';
import { Form } from '@/components/ui/form';
import { Panel } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { savePolicies } from '../_lib/policy-actions';
import { SaveRow } from './save-row';

type NumberField = 'slotIntervalMin' | 'minNoticeMin' | 'maxDaysAhead' | 'freeCancellationMin';

const HOUR = 60;
const DAY = 24 * HOUR;

const periods: Record<number, string> = {
  ...{ 7: '1 week', 14: '2 weeks', 30: '1 month', 60: '2 months' },
  ...{ 90: '3 months', 180: '6 months', 365: '12 months' },
};

/** What can be chosen, and how it is written. */
const choices: Record<
  NumberField,
  { values: readonly number[]; write: (value: number) => string }
> = {
  slotIntervalMin: { values: slotIntervals, write: (value) => `${value} minutes` },
  minNoticeMin: {
    values: [0, 30, HOUR, 2 * HOUR, 4 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY, 7 * DAY],
    write: (value) => (value ? `${writeLength(value)} before` : 'No minimum'),
  },
  maxDaysAhead: {
    values: Object.keys(periods).map(Number),
    write: (value) => `${periods[value] ?? `${value} days`} ahead`,
  },
  freeCancellationMin: {
    values: [0, 2 * HOUR, 4 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY, 7 * DAY],
    write: (value) => (value ? `${writeLength(value)} before` : 'The appointment starts'),
  },
};

export function PoliciesForm({ businessId, saved }: { businessId: string; saved: Policies }) {
  const id = useId();
  const [state, action, isPending] = useActionState(savePolicies, {});
  const [policies, setPolicies] = useState(saved);
  const [isChanged, setIsChanged] = useState(false);
  const change = (next: Partial<Policies>) => {
    setPolicies({ ...policies, ...next });
    setIsChanged(true);
  };

  const select = (name: NumberField, label: string, description: string) => {
    const { values, write } = choices[name];
    // One that was set through the API is not silently changed.
    const options = values.includes(saved[name]) ? values : [saved[name], ...values];
    return (
      <Field label={label} description={description}>
        {(control) => (
          <Select
            {...control}
            name={name}
            value={policies[name]}
            onChange={(event) => change({ [name]: Number(event.target.value) })}
          >
            {options.map((value) => (
              <option key={value} value={value}>
                {write(value)}
              </option>
            ))}
          </Select>
        )}
      </Field>
    );
  };

  return (
    <Panel title="Booking policies">
      <Form
        state={state}
        action={(form) => {
          setIsChanged(false);
          action(form);
        }}
        hidden={{
          businessId,
          customersCanReschedule: policies.customersCanReschedule ? 'yes' : 'no',
        }}
        footer={<SaveRow label="Save policies" {...{ state, isPending, isChanged }} />}
      >
        <div className="grid items-start gap-gutter-lg lg:grid-cols-2">
          {select(
            'slotIntervalMin',
            'Appointments can start every',
            startTimes(policies.slotIntervalMin),
          )}
          {select(
            'minNoticeMin',
            'Customers book at least',
            'So that nobody books an appointment you cannot prepare for.',
          )}
          {select(
            'maxDaysAhead',
            'Customers book at most',
            'Later days are not offered yet. You can still book them yourself.',
          )}
          {select(
            'freeCancellationMin',
            'Free cancellation until',
            'Customers can also cancel later, but then it no longer counts as free.',
          )}
        </div>
        <div className="flex items-center justify-between gap-gutter-lg rounded-tile bg-surface-container-low p-gutter-lg">
          <div className="min-w-0">
            <label htmlFor={id} className="text-label-lg">
              Customers can move their appointment
            </label>
            <p id={`${id}-description`} className="text-label-md text-on-surface-variant">
              Until the same time as free cancellation. After that they have to contact you.
            </p>
          </div>
          <Switch
            id={id}
            aria-describedby={`${id}-description`}
            checked={policies.customersCanReschedule}
            onCheckedChange={(customersCanReschedule) => change({ customersCanReschedule })}
          />
        </div>
        <div role="group" aria-label="What customers read" className="flex flex-col gap-2">
          <p className="text-label-md">What customers read</p>
          <p className="rounded-tile bg-primary-tint p-gutter-lg text-body-md text-on-primary-tint">
            {cancellationText(policies)}
          </p>
        </div>
      </Form>
    </Panel>
  );
}

/** Such as "Customers see 09:00, 09:15, 09:30 …" */
function startTimes(interval: number): string {
  const times = [0, 1, 2].map((index) => toTime(9 * HOUR + index * interval));
  return `Customers see ${times.join(', ')} …`;
}
