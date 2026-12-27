'use client';

import { useId, useState } from 'react';
import { dateSchema } from '@bookly/shared';
import { DayBreaks } from '@/components/schedule/day-breaks';
import { findProblem, toDayHours, toShifts } from '@/components/schedule/day-hours';
import { TimeRange } from '@/components/schedule/time-range';
import { DatePicker } from '@/components/ui/date-picker';
import { Field, FieldError } from '@/components/ui/field';
import { Modal, ModalForm, ModalHeader, type ModalControl } from '@/components/ui/modal';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useSaveAction } from '@/hooks/use-save-action';
import type { FormState } from '@/lib/forms/form-state';
import { saveOverride } from '../_lib/schedule-actions';
import type { OverrideItem } from '../_lib/types';
import { useOverlapCheck } from '@/components/schedule/use-overlap-check';

interface FormProps {
  businessId: string;
  staffId: string;
  today: string;
  /** All of them, to warn before one is replaced. */
  items: OverrideItem[];
  /** Missing for a new one. */
  item?: OverrideItem;
}

export function OverrideDialog({
  open,
  onOpenChange,
  returnFocusTo,
  ...form
}: ModalControl & FormProps) {
  return (
    <Modal {...{ open, onOpenChange, returnFocusTo }} className="sm:max-w-lg">
      <OverrideForm {...form} onSaved={() => onOpenChange(false)} />
    </Modal>
  );
}

function OverrideForm(props: FormProps & { onSaved: () => void }) {
  const { businessId, staffId, today, items, item, onSaved } = props;
  const id = useId();
  const [date, setDate] = useState(item?.date ?? '');
  const [day, setDay] = useState(() =>
    item ? toDayHours(item.shifts) : { ...toDayHours([]), isOpen: true },
  );
  const problem = findProblem(day);
  const { dialog, check } = useOverlapCheck();
  const replaced = item ? undefined : items.find((other) => other.date === date);

  const save = async (): Promise<FormState> => {
    if (!dateSchema.safeParse(date).success || (!item && date < today)) {
      return { fields: { date: 'Choose today or a later day.' } };
    }
    // Already explained next to the times. This moves the focus there.
    if (problem) return { fields: { day: problem.message } };
    const { error, overlaps } = await check((acceptedKey) =>
      saveOverride(businessId, staffId, { date, shifts: toShifts(day) }, acceptedKey),
    );
    return error ? { error } : { isSaved: !overlaps };
  };
  const [state, action, isPending] = useSaveAction(save, onSaved);

  return (
    <>
      <ModalHeader
        title={item ? `Hours on ${item.days}` : 'Add an override'}
        description="Replaces the weekly hours on one day."
      />
      <ModalForm
        {...{ state, action, isPending }}
        submitLabel={item ? 'Save' : 'Add override'}
        pendingLabel="Saving…"
      >
        {!item && (
          <Field label="Day" error={state.fields?.['date']}>
            {(control) => (
              <DatePicker
                {...{ ...control, today }}
                label="Day"
                min={today}
                value={date}
                onChange={setDate}
              />
            )}
          </Field>
        )}
        {replaced && <Notice title="This day already has an override">Saving replaces it.</Notice>}
        <div>
          <SegmentedControl
            label="On this day"
            value={day.isOpen ? 'open' : 'closed'}
            onValueChange={(value) => setDay({ ...day, isOpen: value === 'open' })}
            options={[
              { value: 'open', label: 'Other hours' },
              { value: 'closed', label: 'Not working' },
            ]}
          />
        </div>
        {day.isOpen && (
          <div className="flex flex-col items-start gap-gutter-md">
            <TimeRange
              label="Hours"
              start={day.start}
              end={day.end}
              onChange={(span) => setDay({ ...day, ...span })}
              isWrong={problem?.at === 'day'}
              describedBy={`${id}-problem`}
            />
            <DayBreaks
              day={day}
              when="on this day"
              defaultOpen
              onChange={setDay}
              wrongIndex={typeof problem?.at === 'number' ? problem.at : undefined}
              describedBy={`${id}-problem`}
            />
            {problem && <FieldError id={`${id}-problem`}>{problem.message}</FieldError>}
          </div>
        )}
      </ModalForm>
      {dialog}
    </>
  );
}
