import { z } from 'zod';
import { MAX_PRICE_MINOR } from '../money.js';
import { currencySchema, optional } from './businesses.js';

const nameSchema = z.string().trim().min(1).max(100);

export const serviceLimits = {
  duration: { min: 5, max: 720 },
  buffer: { min: 0, max: 240 },
};

const minutes = ({ min, max }: { min: number; max: number }) => z.int().min(min).max(max);

export const paymentModeSchema = z.enum(['none', 'deposit', 'full']);
export type PaymentMode = z.output<typeof paymentModeSchema>;

/** What customers pay online when they book. */
export const servicePaymentSchema = z.discriminatedUnion('mode', [
  /** Everything is paid at the appointment. */
  z.object({ mode: z.literal('none') }),
  /** The rest is paid at the appointment. */
  z.object({
    mode: z.literal('deposit'),
    depositMinor: z.int().min(1).max(MAX_PRICE_MINOR).meta({ example: 2000 }),
  }),
  z.object({ mode: z.literal('full') }),
]);

/** The whole service, as its form sends it. */
export const saveServiceSchema = z.object({
  name: nameSchema,
  /** Null for a service without a category. */
  categoryId: optional(z.uuid()),
  /** Public. */
  description: optional(z.string().trim().max(500)),
  durationMin: minutes(serviceLimits.duration).meta({ example: 45 }),
  bufferBeforeMin: minutes(serviceLimits.buffer),
  bufferAfterMin: minutes(serviceLimits.buffer),
  priceMinor: z.int().min(0).max(MAX_PRICE_MINOR).meta({ example: 8500 }),
  /** What the price was entered in. Refused when the business now uses another one. */
  currency: currencySchema,
  /** Leave it out to change nothing. A new service is then paid at the appointment. */
  payment: servicePaymentSchema.optional(),
  /** Who offers it. Leave it out to change nothing. */
  staffIds: z.array(z.uuid()).max(500).optional(),
});
export type SaveServiceInput = z.output<typeof saveServiceSchema>;

export const serviceResponseSchema = z.object({
  id: z.uuid(),
  categoryId: z.uuid().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  durationMin: z.int(),
  bufferBeforeMin: z.int(),
  bufferAfterMin: z.int(),
  priceMinor: z.int(),
  paymentMode: paymentModeSchema,
  /** Only for a deposit. */
  depositMinor: z.int().nullable(),
  /** False means archived. */
  active: z.boolean(),
});
export type ServiceResponse = z.output<typeof serviceResponseSchema>;

export const saveServiceCategorySchema = z.object({ name: nameSchema });
export type SaveServiceCategoryInput = z.output<typeof saveServiceCategorySchema>;

export const serviceCategoryResponseSchema = z.object({ id: z.uuid(), name: z.string() });
export type ServiceCategoryResponse = z.output<typeof serviceCategoryResponseSchema>;

/** Both lists are in the order in which customers see them. */
export const serviceListResponseSchema = z.object({
  /** Of all prices. */
  currency: z.string(),
  /** Whether customers can pay online. Without it, services with a payment cannot be booked. */
  canTakePayments: z.boolean(),
  categories: z.array(serviceCategoryResponseSchema),
  services: z.array(serviceResponseSchema),
});
export type ServiceListResponse = z.output<typeof serviceListResponseSchema>;

export const moveSchema = z.object({ direction: z.enum(['up', 'down']) });
export type MoveInput = z.output<typeof moveSchema>;
export type MoveDirection = MoveInput['direction'];
