'use server';

import {
  idSchema,
  onlineMinimum,
  parsePrice,
  paymentModeSchema,
  paymentProblem,
  saveServiceSchema,
  serviceResponseSchema,
} from '@bookly/shared';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';
import { formatPrice } from '@/lib/format';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';

/** An empty field, or anything but digits, is not a number of minutes. */
const wholeNumber = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value) : undefined);

const serviceFields = [
  ...['name', 'categoryId', 'description', 'durationMin', 'price'],
  ...['bufferBeforeMin', 'bufferAfterMin', 'paymentMode', 'deposit'],
];

export async function saveService(_state: FormState, form: FormData): Promise<FormState> {
  const values = Object.fromEntries(serviceFields.map((name) => [name, text(form, name)]));
  const currency = text(form, 'currency');
  const payment = readPayment(form, currency);
  const input = saveServiceSchema.safeParse({
    ...values,
    payment,
    currency,
    staffIds: form.has('hasStaff') ? form.getAll('staffIds') : undefined,
    priceMinor: parsePrice(text(form, 'price'), currency),
    durationMin: wholeNumber(text(form, 'durationMin')),
    bufferBeforeMin: wholeNumber(text(form, 'bufferBeforeMin') || '0'),
    bufferAfterMin: wholeNumber(text(form, 'bufferAfterMin') || '0'),
  });
  if (!input.success) {
    const buffer = 'Enter 0 to 240 minutes.';
    const {
      priceMinor: price,
      payment: deposit,
      ...fields
    } = fieldErrors(input.error, {
      description: 'Use up to 500 characters.',
      durationMin: 'Enter 5 to 720 minutes.',
      bufferBeforeMin: buffer,
      bufferAfterMin: buffer,
      payment: 'Enter only the number, such as 20.',
      priceMinor:
        'Enter only the number, such as 85 or 1200, without separators for thousands. For a free service, enter 0.',
    });
    return { fields: { ...fields, ...(price && { price }), ...(deposit && { deposit }) }, values };
  }
  const problem = payment && describeProblem(input.data.priceMinor, payment, currency);
  if (problem) return { fields: problem, values };
  const id = text(form, 'serviceId');
  const list = `/businesses/${idSchema.parse(text(form, 'businessId'))}/services` as const;
  const error = await runChange(() =>
    api(id ? `${list}/${idSchema.parse(id)}` : list, {
      method: id ? 'PATCH' : 'POST',
      body: input.data,
      response: serviceResponseSchema,
    }),
  );
  return error ? { error, values } : { isSaved: true };
}

type Payment = NonNullable<ReturnType<typeof readPayment>>;

/** Undefined when the form does not ask for it, so that nothing changes. */
function readPayment(form: FormData, currency: string) {
  if (!form.has('paymentMode')) return undefined;
  const mode = paymentModeSchema.parse(text(form, 'paymentMode'));
  return mode === 'deposit'
    ? { mode, depositMinor: parsePrice(text(form, 'deposit'), currency) }
    : { mode };
}

/** The API refuses the same, but cannot say which field is wrong. */
function describeProblem(
  priceMinor: number,
  payment: Payment,
  currency: string,
): Record<string, string> | undefined {
  const { mode } = payment;
  const depositMinor = (mode === 'deposit' && payment.depositMinor) || null;
  switch (paymentProblem({ priceMinor, paymentMode: mode, depositMinor }, currency)) {
    case 'currency':
      return { paymentMode: `Customers cannot pay online in ${currency}.` };
    case 'too_low': {
      const least = formatPrice(onlineMinimum(currency) ?? 0, currency, 'en-GB');
      return { [mode === 'deposit' ? 'deposit' : 'price']: `Online, the least is ${least}.` };
    }
    case 'not_below_price':
      return {
        deposit: 'It has to be less than the price. For all of it, choose the full price.',
      };
    default:
      return undefined;
  }
}
