import { Stripe } from 'stripe';
import { z } from 'zod';
import { toPaymentsError } from './errors.js';

// The names of our IDs at Stripe.
const TENANT = 'bookly_business_id';
const PAYMENT = 'bookly_payment_id';

const capability = z
  .object({ status: z.enum(['active', 'pending', 'restricted', 'rejected', 'unsupported']) })
  .nullish()
  .transform((value) => value?.status ?? null);

/** The few things we use. Everything else, such as names and addresses, is dropped here. */
const accountSchema = z
  .object({
    id: z.string(),
    closed: z.boolean().nullish(),
    configuration: z
      .object({
        merchant: z
          .object({
            capabilities: z
              .object({
                card_payments: capability,
                stripe_balance: z.object({ payouts: capability }).nullish(),
              })
              .nullish(),
          })
          .nullish(),
      })
      .nullish(),
    requirements: z
      .object({
        entries: z
          .array(
            z.object({
              awaiting_action_from: z.string(),
              minimum_deadline: z.object({ status: z.string() }),
            }),
          )
          .nullish(),
      })
      .nullish(),
  })
  .transform(({ id, closed, configuration, requirements }) => {
    const capabilities = configuration?.merchant?.capabilities;
    return {
      id,
      isClosed: closed ?? false,
      cardPayments: capabilities?.card_payments ?? null,
      payouts: capabilities?.stripe_balance?.payouts ?? null,
      // What is only due one day (eventually_due) can wait.
      waitsForOwner: (requirements?.entries ?? []).some(
        ({ awaiting_action_from, minimum_deadline }) =>
          awaiting_action_from === 'user' &&
          ['currently_due', 'past_due'].includes(minimum_deadline.status),
      ),
    };
  });
export type PaymentAccountState = z.output<typeof accountSchema>;

export interface NewAccount {
  businessName: string;
  /** Of the owner, for Stripe to write to */
  email: string;
  /** ISO 3166, such as DK. Cannot change later. */
  country: string;
}

export interface OnboardingLink {
  accountId: string;
  /** Where Stripe leads people afterwards, whether or not they have finished. */
  returnUrl: string;
  /** Where it leads them when the link was already used or is too old. */
  expiredUrl: string;
}

const paymentSchema = z
  .object({
    ...{ id: z.string(), status: z.string(), amount: z.int(), amount_received: z.int().nullish() },
    ...{ currency: z.string(), client_secret: z.string().nullish() },
    metadata: z.record(z.string(), z.string()).nullish(),
  })
  .transform(({ id, status, amount, amount_received, currency, client_secret, metadata }) => ({
    id,
    /** `waiting`: the customer has not paid yet, or the last attempt failed. */
    status:
      status === 'succeeded' || status === 'processing' || status === 'canceled'
        ? status
        : ('waiting' as const),
    amountMinor: amount,
    receivedMinor: amount_received ?? 0,
    currency: currency.toUpperCase(),
    /** With it, a browser can pay. Only for the customer: never log or store it. */
    clientSecret: client_secret ?? null,
    /** The business can change these at Stripe, so check them. */
    tenantId: metadata?.[TENANT] ?? null,
    paymentId: metadata?.[PAYMENT] ?? null,
  }));
export type PaymentState = z.output<typeof paymentSchema>;

export interface NewPayment {
  /** Of the business, which gets the money */
  accountId: string;
  /** For a currency where Stripe counts the decimals as we do, see onlineMinimum(). */
  amountMinor: number;
  currency: string;
  /** Ours, to find it again when it was paid */
  tenantId: string;
  paymentId: string;
}

export interface Payments {
  /** The same key and account always give the same result. */
  createAccount(account: NewAccount, idempotencyKey: string): Promise<PaymentAccountState>;
  /** Works once and for a few minutes. Only for the owner: do not log or store it. */
  createOnboardingLink(link: OnboardingLink): Promise<string>;
  fetchAccount(id: string): Promise<PaymentAccountState>;
  /** Safe to repeat: the same payment always gives the same result. */
  createPayment(payment: NewPayment): Promise<PaymentState>;
  fetchPayment(id: string, accountId: string): Promise<PaymentState>;
}

const include: Stripe.V2.Core.AccountRetrieveParams.Include[] = [
  'configuration.merchant',
  'requirements',
];

export interface PaymentsOptions {
  secretKey: string;
  /** For tests */
  request?: typeof fetch;
}

/** The only place that calls Stripe. Every error is a PaymentsError. */
export function createPayments({ secretKey, request }: PaymentsOptions): Payments {
  const stripe = new Stripe(secretKey, {
    // Someone is waiting for the page. The web app gives up after ten seconds.
    ...{ timeout: 4000, maxNetworkRetries: 1, telemetry: false },
    ...(request && { httpClient: Stripe.createFetchHttpClient(request) }),
  });
  const run = async <T>(call: () => Promise<T>): Promise<T> => {
    try {
      return await call();
    } catch (error) {
      throw toPaymentsError(error);
    }
  };

  return {
    createAccount: ({ businessName, email, country }, idempotencyKey) =>
      run(async () =>
        accountSchema.parse(
          await stripe.v2.core.accounts.create(
            {
              ...{ display_name: businessName, contact_email: email, include },
              identity: { country },
              // The business has the normal Stripe Dashboard, pays Stripe's fees itself, and
              // Stripe carries losses. None of this can change later.
              dashboard: 'full',
              defaults: {
                responsibilities: { fees_collector: 'stripe', losses_collector: 'stripe' },
              },
              // Requested right away, so that Stripe says what is missing from the start.
              configuration: {
                merchant: { capabilities: { card_payments: { requested: true } } },
              },
            },
            // Takes Stripe about five seconds, so once, but with more time. If it is still too
            // slow, the next click gets the same account.
            { idempotencyKey, timeout: 8000, maxNetworkRetries: 0 },
          ),
        ),
      ),

    createOnboardingLink: ({ accountId, returnUrl, expiredUrl }) =>
      run(async () => {
        const { url } = await stripe.v2.core.accountLinks.create({
          account: accountId,
          use_case: {
            type: 'account_onboarding',
            account_onboarding: {
              // Everything at once, so that nothing stops working later.
              collection_options: { fields: 'eventually_due' },
              ...{ return_url: returnUrl, refresh_url: expiredUrl },
            },
          },
        });
        return url;
      }),

    fetchAccount: (id) =>
      run(async () => accountSchema.parse(await stripe.v2.core.accounts.retrieve(id, { include }))),

    createPayment: ({ accountId, amountMinor, currency, tenantId, paymentId }) =>
      run(async () =>
        paymentSchema.parse(
          await stripe.paymentIntents.create(
            {
              ...{ amount: amountMinor, currency: currency.toLowerCase() },
              // They answer at once. Others can take days, and a time is held for minutes.
              allowed_payment_method_types: ['card'],
              metadata: { [TENANT]: tenantId, [PAYMENT]: paymentId },
            },
            { stripeAccount: accountId, idempotencyKey: `payment-${paymentId}` },
          ),
        ),
      ),

    fetchPayment: (id, accountId) =>
      run(async () =>
        paymentSchema.parse(
          await stripe.paymentIntents.retrieve(id, {}, { stripeAccount: accountId }),
        ),
      ),
  };
}
