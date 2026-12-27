'use server';

import {
  customerSearchResponseSchema,
  customerSearchSchema,
  idSchema,
  manualBookingResponseSchema,
  manualBookingSchema,
  manualCustomerSchema,
  manualMoveSchema,
} from '@bookly/shared';
import { z } from 'zod';
import { toMinutes } from '@/components/schedule/day-hours';
import type { Suggestion } from '@/components/ui/combobox';
import { ApiError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-messages';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';

// The ID of the business comes from the page, not the cookie.

const appointmentsPath = (businessId: string) =>
  `/businesses/${idSchema.parse(businessId)}/appointments` as const;
const appointmentPath = (businessId: string, id: string) =>
  `${appointmentsPath(businessId)}/${idSchema.parse(id)}` as const;

export interface AppointmentState extends FormState {
  /** Nothing was saved yet: ask first. */
  isOutside?: boolean;
  /** The new appointment, or the one that moved. */
  id?: string;
}

/** Problems that belong to a field, so that they show next to it. */
const placeOf: Record<string, string> = {
  SLOT_TAKEN: 'time',
  TIME_DOES_NOT_EXIST: 'time',
  DATE_IN_PAST: 'date',
  TIME_IN_PAST: 'time',
};
const special = {
  SLOT_TAKEN: 'Another appointment or its buffer is in the way. Choose another time.',
  STAFF_NOT_FOUND: 'This person does not offer this service any more.',
};

/** Runs the request and sorts out what went wrong. */
async function save(run: () => Promise<string>): Promise<AppointmentState> {
  let result: AppointmentState = {};
  const error = await runChange(async () => {
    try {
      result = { isSaved: true, id: await run() };
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      const field = placeOf[problem.code];
      if (problem.code === 'OUTSIDE_WORKING_TIME') result = { isOutside: true };
      else if (field) result = { fields: { [field]: errorMessage(problem.code, special) } };
      else throw problem;
    }
  }, special);
  return error ? { error } : result;
}

const placeFrom = (form: FormData) => ({
  staffId: text(form, 'staffId'),
  date: text(form, 'date'),
  startMin: toMinutes(text(form, 'time'), 'start'),
  isOutsideAccepted: text(form, 'isOutsideAccepted') === 'yes',
});

const messages = {
  serviceId: 'Choose a service.',
  staffId: 'Choose who does it.',
  date: 'Choose a day.',
  startMin: 'Choose a free time or enter one, such as 14:30.',
};

/** The field is called time, and what the API gets startMin. */
function toFields(error: z.ZodError): Record<string, string | undefined> {
  const { startMin, ...fields } = fieldErrors(error, messages);
  return { ...fields, ...(startMin && { time: startMin }) };
}

export async function bookByHand(
  _state: AppointmentState,
  form: FormData,
): Promise<AppointmentState> {
  const customerId = text(form, 'customerId');
  const person = manualCustomerSchema.safeParse({
    ...{ name: text(form, 'name'), email: text(form, 'email'), phone: text(form, 'phone') },
  });
  const input = manualBookingSchema.safeParse({
    ...{ ...placeFrom(form), serviceId: text(form, 'serviceId') },
    customer: customerId
      ? { id: customerId }
      : (person.data ?? { name: '-', email: '', phone: '' }),
    price: { minor: Number(text(form, 'priceMinor')), currency: text(form, 'currency') },
    idempotencyKey: text(form, 'idempotencyKey'),
  });
  if (!input.success || (!customerId && !person.success)) {
    return {
      fields: {
        ...(input.error && toFields(input.error)),
        ...(!customerId &&
          person.error &&
          fieldErrors(person.error, {
            phone: 'Enter a phone number, such as +45 12 34 56 78.',
          })),
      },
    };
  }
  return save(async () => {
    const { id } = await api(appointmentsPath(text(form, 'businessId')), {
      ...{ method: 'POST', body: input.data, response: manualBookingResponseSchema },
    });
    return id;
  });
}

export async function moveByHand(
  _state: AppointmentState,
  form: FormData,
): Promise<AppointmentState> {
  const id = text(form, 'appointmentId');
  const input = manualMoveSchema.safeParse(placeFrom(form));
  if (!input.success) return { fields: toFields(input.error) };
  return save(async () => {
    await api(`${appointmentPath(text(form, 'businessId'), id)}/move`, {
      ...{ method: 'POST', body: input.data, response: z.undefined() },
    });
    return id;
  });
}

const changes = z.enum(['cancel', 'no-show', 'undo-no-show']);
export type AppointmentChange = z.output<typeof changes>;

/** Returns what went wrong, or nothing. */
export async function changeAppointment(
  businessId: string,
  id: string,
  change: AppointmentChange,
): Promise<string | undefined> {
  return runChange(
    () =>
      api(`${appointmentPath(businessId, id)}/${changes.parse(change)}`, {
        ...{ method: 'POST', response: z.undefined() },
      }),
    {
      SLOT_TAKEN: 'Someone else has this time now, so it stays a no-show.',
      APPOINTMENT_NOT_CHANGEABLE: 'This is no longer possible. The calendar now shows why.',
    },
  );
}

/** Suggestions while someone types a name. Without any when something goes wrong. */
export async function findCustomers(businessId: string, query: string): Promise<Suggestion[]> {
  const input = customerSearchSchema.safeParse({ query });
  if (!input.success) return [];
  try {
    const { customers } = await api(`/businesses/${idSchema.parse(businessId)}/customers/search`, {
      method: 'POST',
      body: input.data,
      response: customerSearchResponseSchema,
    });
    return customers.map(({ id, name, phone, email }) => ({
      ...{ id, label: name },
      detail: [phone, email].filter(Boolean).join(' · ') || undefined,
    }));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return [];
  }
}
