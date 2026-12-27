'use client';

import { useEffect, useRef, useState } from 'react';
import type { StaffResponse, WeeklyShift } from '@bookly/shared';
import { PencilIcon, PlusIcon } from 'lucide-react';
import {
  findProblem,
  toShifts,
  totalOf,
  toWeek,
  toWeeklyShifts,
} from '@/components/schedule/day-hours';
import { useOverlapCheck } from '@/components/schedule/use-overlap-check';
import { WeekRows } from '@/components/schedule/week-rows';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { CheckboxGroup } from '@/components/ui/checkbox-group';
import { Field } from '@/components/ui/field';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { ListRow } from '@/components/ui/list-row';
import { Panel } from '@/components/ui/panel';
import { useSaveAction } from '@/hooks/use-save-action';
import { GENERAL_ERROR } from '@/lib/api/error-messages';
import { formatDuration } from '@/lib/format';
import type { FormState } from '@/lib/forms/form-state';
import { saveHours } from '@/lib/schedules/save-hours';
import { savePerson } from '../_lib/save-person';

interface Person extends StaffResponse {
  hours: WeeklyShift[];
}

interface StaffSetupProps {
  businessId: string;
  people: Person[];
  serviceIds: string[];
  /** The login of the reader, if nobody has it yet */
  ownLogin: string | null;
}

/** What someone new gets: Monday to Friday, 09:00 to 17:00. */
const firstHours = [1, 2, 3, 4, 5].map((weekday) => ({
  ...{ weekday, startMin: 9 * 60, endMin: 17 * 60 },
}));

export function StaffSetup({ people, ...shared }: StaffSetupProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<string | undefined>(people.length === 0 ? 'new' : undefined);
  // Fixed while the form is open: a new person is saved before their hours are.
  const [editing, setEditing] = useState<Person>();
  const [isFirst, setIsFirst] = useState(people.length === 0);
  const [saved, setSaved] = useState({ count: 0, message: '' });
  // The form is gone then. The first time, the list comes only with the answer.
  useEffect(() => {
    if (saved.count > 0) heading.current?.focus();
  }, [saved.count]);
  const start = (person?: Person) => {
    setEditing(person);
    setIsFirst(false);
    setOpen(person?.id ?? 'new');
  };
  return (
    <>
      <p role="status" className="sr-only">
        {saved.message}
      </p>
      {people.length > 0 && !isFirst && (
        <Panel
          title="Your team"
          titleRef={heading}
          actions={
            !open && (
              <Button variant="secondary" onClick={() => start()}>
                <PlusIcon aria-hidden />
                Add someone
              </Button>
            )
          }
        >
          <ul className="flex flex-col gap-gutter-sm">
            {people.map((person) => (
              <ListRow key={person.id}>
                <Avatar name={person.name} src={person.photoUrl ?? undefined} />
                <div className="min-w-0 flex-1">
                  <p className="text-body-strong wrap-anywhere">{person.name}</p>
                  <p className="text-label-md text-on-surface-variant">{describe(person)}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={`Edit ${person.name}`}
                  onClick={() => start(person)}
                >
                  <PencilIcon aria-hidden />
                </Button>
              </ListRow>
            ))}
          </ul>
        </Panel>
      )}
      {open && (
        <PersonForm
          key={open}
          {...shared}
          person={editing}
          isFirst={isFirst}
          onCancel={isFirst ? undefined : () => setOpen(undefined)}
          onSaved={(name) => {
            setOpen(undefined);
            setIsFirst(false);
            setSaved(({ count }) => ({ count: count + 1, message: `${name} saved` }));
          }}
        />
      )}
      <p className="text-label-md text-on-surface-variant">
        Photos, job titles, single days and time off are under Staff later.
      </p>
    </>
  );
}

function describe({ hours, bookable, serviceIds }: Person): string {
  if (!bookable) return 'Not bookable online';
  if (serviceIds.length === 0) return 'Offers no services';
  return hours.length > 0 ? `${formatDuration(totalOf(hours))} a week` : 'No working hours';
}

interface PersonFormProps extends Omit<StaffSetupProps, 'people'> {
  /** Missing for a new one. */
  person: Person | undefined;
  isFirst: boolean;
  onCancel: (() => void) | undefined;
  onSaved: (name: string) => void;
}

function PersonForm(props: PersonFormProps) {
  const { businessId, person, isFirst, onCancel, onSaved } = props;
  // Fixed, because saving the person reloads the page, before the hours are saved.
  const [{ serviceIds, ownLogin }] = useState(props);
  const [week, setWeek] = useState(() => toWeek(person?.hours ?? firstHours));
  const savedId = useRef(person?.id);
  const name = useRef('');
  const { dialog, check } = useOverlapCheck();

  const save = async (_before: FormState, form: FormData): Promise<FormState> => {
    name.current = String(form.get('name'));
    const shifts = toWeeklyShifts(week);
    if (week.some(findProblem)) return { error: 'Check the marked working hours.' };
    if (shifts.length === 0) return { error: 'Choose at least one working day.' };
    const isYou = form.has('isYou');
    const { id, error, fields } = await savePerson(businessId, savedId.current, {
      name: name.current,
      title: person?.title ?? null,
      membershipId: person?.membershipId ?? (isYou ? ownLogin : null),
      serviceIds: person && person.serviceIds.length > 0 ? person.serviceIds : serviceIds,
    });
    if (fields) return { fields };
    if (!id) return { error: error ?? GENERAL_ERROR };
    // Another try changes this person instead of adding a second one.
    savedId.current = id;
    const result = await check((key) => saveHours(businessId, id, shifts, key));
    if (result.error) return { error: result.error };
    return { isSaved: !result.overlaps };
  };
  const [state, action, isPending] = useSaveAction(save, () => onSaved(name.current));

  const total = week.flatMap((day) => (findProblem(day) ? [] : toShifts(day)));
  return (
    <Panel title={person ? `Edit ${person.name}` : 'Add a person'}>
      <Form
        {...{ state, action }}
        footer={
          <div className="flex flex-wrap gap-gutter-md">
            <Button type="submit" pendingLabel={isPending && 'Saving…'}>
              {person ? 'Save person' : 'Add person'}
            </Button>
            {onCancel && (
              <Button variant="neutral" disabled={isPending} onClick={onCancel}>
                Cancel
              </Button>
            )}
          </div>
        }
      >
        <Field
          label="Name"
          description="Customers see it when they choose."
          error={state.fields?.['name']}
        >
          {(control) => (
            <Input
              {...control}
              name="name"
              autoComplete={isFirst ? 'name' : 'off'}
              maxLength={100}
              defaultValue={person?.name}
              required
            />
          )}
        </Field>
        {ownLogin && !person?.membershipId && (
          <CheckboxGroup
            label="Login"
            description="Connects your login, so that you find your own schedule."
            name="isYou"
            options={[{ value: 'yes', label: 'This is me' }]}
            defaultValue={isFirst ? ['yes'] : []}
          />
        )}
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
            <h3 className="text-title-md">Weekly hours</h3>
            <p className="text-label-md text-on-surface-variant tabular-nums">
              {formatDuration(totalOf(total))} a week
            </p>
          </div>
          <WeekRows week={week} onChange={setWeek} />
        </div>
      </Form>
      {dialog}
    </Panel>
  );
}
