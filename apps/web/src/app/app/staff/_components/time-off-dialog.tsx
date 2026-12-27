'use client';

import { useId, useState } from 'react';
import { TimeRange } from '@/components/schedule/time-range';
import { toTime } from '@/components/schedule/day-hours';
import { DatePicker } from '@/components/ui/date-picker';
import { Field, FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal, ModalForm, ModalHeader, type ModalControl } from '@/components/ui/modal';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useSaveAction } from '@/hooks/use-save-action';
import { saveTimeOff } from '../_lib/schedule-actions';
import type { TimeOffItem } from '../_lib/types';
import { useOverlapCheck } from '@/components/schedule/use-overlap-check';

interface FormProps {
  businessId: string;
  /** Null for a holiday of the whole business. */
  staffId: string | null;
  today: string;
  title: string;
  description?: string | undefined;
  submitLabel: string;
  reasonLabel: string;
  reasonHint: string;
  /** Missing for a new one. */
  item?: TimeOffItem;
}

export function TimeOffDialog({
  open,
  onOpenChange,
  returnFocusTo,
  ...form
}: ModalControl & FormProps) {
  return (
    <Modal {...{ open, onOpenChange, returnFocusTo }} className="sm:max-w-lg">
      <TimeOffForm {...form} onSaved={() => onOpenChange(false)} />
    </Modal>
  );
}

function TimeOffForm(props: FormProps & { onSaved: () => void }) {
  const { businessId, staffId, today, item, onSaved } = props;
  const id = useId();
  const { dialog, check } = useOverlapCheck();
  const [state, action, isPending] = useSaveAction(
    (before, form) =>
      check((acceptedKey) => {
        if (acceptedKey) form.set('acceptedKey', acceptedKey);
        return saveTimeOff(before, form);
      }),
    onSaved,
  );
  const [length, setLength] = useState(item && item.startMin !== null ? 'hours' : 'days');
  const [first, setFirst] = useState(item?.startsOn ?? '');
  const [last, setLast] = useState(item?.endsOn ?? '');
  const [times, setTimes] = useState({
    start: toTime(item?.startMin ?? 9 * 60),
    end: toTime(item?.endMin ?? 12 * 60),
  });
  const isPartOfDay = length === 'hours';
  const changeFirst = (date: string) => {
    setFirst(date);
    // Most time off is a single day or starts from there.
    if (!last || last < date) setLast(date);
  };
  return (
    <>
      <ModalHeader title={props.title} description={props.description} />
      <ModalForm
        {...{ state, action, isPending }}
        submitLabel={props.submitLabel}
        pendingLabel="Saving…"
        hidden={{
          ...{ businessId, staffId: staffId ?? '', timeOffId: item?.id ?? '', length },
          ...{ startMin: times.start, endMin: times.end },
        }}
      >
        <div>
          <SegmentedControl
            label="How long"
            value={length}
            onValueChange={setLength}
            options={[
              { value: 'days', label: 'Whole days' },
              { value: 'hours', label: 'Part of a day' },
            ]}
          />
        </div>
        <div className="grid gap-gutter-lg sm:grid-cols-2">
          <Field label={isPartOfDay ? 'Day' : 'First day'} error={state.fields?.['startsOn']}>
            {(control) => (
              <DatePicker
                {...{ ...control, today }}
                label={isPartOfDay ? 'Day' : 'First day'}
                name="startsOn"
                value={first}
                onChange={changeFirst}
              />
            )}
          </Field>
          {!isPartOfDay && (
            <Field label="Last day" error={state.fields?.['endsOn']}>
              {(control) => (
                <DatePicker
                  {...{ ...control, today }}
                  label="Last day"
                  name="endsOn"
                  min={first > today ? first : today}
                  value={last}
                  onChange={setLast}
                />
              )}
            </Field>
          )}
        </div>
        {isPartOfDay && (
          <div className="flex flex-col gap-gutter-sm">
            <TimeRange
              label="Time off"
              {...times}
              onChange={setTimes}
              isWrong={Boolean(state.fields?.['endMin'])}
              describedBy={`${id}-times`}
            />
            {state.fields?.['endMin'] && (
              <FieldError id={`${id}-times`}>{state.fields['endMin']}</FieldError>
            )}
          </div>
        )}
        <Field
          label={props.reasonLabel}
          description={props.reasonHint}
          error={state.fields?.['reason']}
        >
          {(control) => (
            <Input
              {...control}
              name="reason"
              autoComplete="off"
              maxLength={200}
              defaultValue={item?.reason ?? ''}
            />
          )}
        </Field>
      </ModalForm>
      {dialog}
    </>
  );
}
