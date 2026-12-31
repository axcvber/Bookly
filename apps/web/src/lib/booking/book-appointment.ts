'use server';

import { bookedResponseSchema, bookingSchema, type BookedResponse } from '@bookly/shared';
import { refresh } from 'next/cache';
import { ApiError } from '@/lib/api/client';
import { apiErrorMessage, errorMessage } from '@/lib/api/error-messages';
import { publicApi } from '@/lib/api/public-api';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';

const forCustomers = {
  PAYMENTS_NOT_READY: 'You cannot book this online right now. Please contact the business.',
  STRIPE_REFUSED: 'This cannot be paid online. Please contact the business to book it.',
  STRIPE_NOT_AVAILABLE:
    'The payment cannot start right now. Your time is held for a few minutes, so please try again.',
};

export interface BookingState extends FormState {
  booked?: BookedResponse;
  /** The time that someone else got. */
  taken?: string;
}

/** Everything comes from outside, also the hidden fields. The API checks it all again. */
export async function bookAppointment(_state: BookingState, form: FormData): Promise<BookingState> {
  const values = {
    name: text(form, 'name'),
    email: text(form, 'email'),
    phone: text(form, 'phone'),
  };
  const customer = bookingSchema.shape.customer.safeParse(values);
  if (!customer.success) {
    const fields = fieldErrors(customer.error, {
      phone: 'Enter a phone number, such as +45 12 34 56 78.',
    });
    return { fields, values };
  }
  const startsAt = text(form, 'startsAt');
  const input = bookingSchema.safeParse({
    ...{ serviceId: text(form, 'serviceId'), staffId: text(form, 'staffId') || null, startsAt },
    customer: customer.data,
    price: {
      minor: Number(text(form, 'priceMinor')),
      dueMinor: Number(text(form, 'dueMinor')),
      currency: text(form, 'currency'),
    },
    idempotencyKey: text(form, 'idempotencyKey'),
  });
  if (!input.success) return { error: errorMessage(undefined), values };
  try {
    const booked = await publicApi(text(form, 'slug'), '/appointments', {
      ...{ method: 'POST', body: input.data, response: bookedResponseSchema },
    });
    return { booked, values };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === 'SLOT_TAKEN') return { taken: startsAt, values };
    // The page shows an old price or an old service.
    if (!error.isUnexpected && error.code !== 'RATE_LIMITED') refresh();
    return { error: apiErrorMessage(error, forCustomers), values };
  }
}
