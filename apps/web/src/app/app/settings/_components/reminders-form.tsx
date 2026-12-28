'use client';

import { useActionState, useRef, useState } from 'react';
import { MAX_REMINDERS } from '@bookly/shared';
import { PlusIcon, XIcon } from 'lucide-react';
import { writeLength } from '@/components/booking/policy-text';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Panel } from '@/components/ui/panel';
import { Select } from '@/components/ui/select';
import { saveReminders } from '../_lib/reminder-actions';
import { SaveRow } from './save-row';

const HOUR = 60;
const DAY = 24 * HOUR;
const choices = [HOUR, 2 * HOUR, 4 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY, 7 * DAY];

export function RemindersForm({ businessId, saved }: { businessId: string; saved: number[] }) {
  const [state, action, isPending] = useActionState(saveReminders, {});
  const [offsets, setOffsets] = useState(saved);
  const [isChanged, setIsChanged] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const change = (next: number[]) => {
    setOffsets(next);
    setIsChanged(true);
  };
  // One that was set through the API is not silently changed.
  const all = [...new Set([...choices, ...saved])].sort((a, b) => a - b);
  const unused = all.filter((minutes) => !offsets.includes(minutes));

  return (
    <Panel title="Reminders">
      <Form
        state={state}
        action={(form) => {
          setIsChanged(false);
          action(form);
        }}
        hidden={{ businessId }}
        footer={<SaveRow label="Save reminders" {...{ state, isPending, isChanged }} />}
      >
        <p className="text-body-md text-on-surface-variant">
          Customers with an email address get one before their appointment. Changes count for new
          and moved appointments.
        </p>
        {offsets.length > 0 ? (
          <ul className="flex flex-col gap-gutter-sm">
            {offsets.map((offset, index) => (
              // By place, so that a list keeps the focus when its value changes.
              <li key={index} className="flex items-center gap-gutter-sm">
                <div className="min-w-0 flex-1 sm:max-w-80">
                  <Select
                    name="offsetMin"
                    aria-label={`Reminder ${index + 1}`}
                    value={offset}
                    onChange={(event) => change(offsets.with(index, Number(event.target.value)))}
                  >
                    {all.map((minutes) => (
                      <option
                        key={minutes}
                        value={minutes}
                        disabled={minutes !== offset && offsets.includes(minutes)}
                      >
                        {writeLength(minutes)} before
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove the reminder ${writeLength(offset)} before`}
                  onClick={() => {
                    change(offsets.toSpliced(index, 1));
                    addButton.current?.focus();
                  }}
                >
                  <XIcon aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-strong">Customers get no reminder.</p>
        )}
        <Button
          ref={addButton}
          variant="neutral"
          className="self-start"
          disabled={offsets.length >= MAX_REMINDERS}
          // It keeps the focus after a reminder was removed or the last one added.
          focusableWhenDisabled
          onClick={() => change([...offsets, unused.includes(DAY) ? DAY : (unused[0] ?? HOUR)])}
        >
          <PlusIcon aria-hidden />
          Add reminder
        </Button>
      </Form>
    </Panel>
  );
}
