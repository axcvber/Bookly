interface Limit {
  max: number;
  seconds: number;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** For one visitor each. What a route needs is in its `@Endpoint()`. */
export const visitorLimits = {
  page: [{ max: 60, seconds: MINUTE }],
  times: [{ max: 120, seconds: MINUTE }],
  // A hold lasts 10 minutes, so this is also how many someone can have at once.
  book: [
    { max: 5, seconds: 10 * MINUTE },
    { max: 30, seconds: 24 * HOUR },
  ],
  // The page asks every few seconds until the payment is confirmed.
  pay: [{ max: 120, seconds: MINUTE }],
  change: [{ max: 20, seconds: 10 * MINUTE }],
} satisfies Record<string, Limit[]>;
export type VisitorLimit = keyof typeof visitorLimits;

/**
 * Before the web app calls Supabase. There is none for an email alone when signing
 * in: with it, anyone could lock out an owner by typing wrong passwords.
 */
export const authLimits = {
  signIn: {
    visitorAndEmail: { max: 10, seconds: 15 * MINUTE },
    visitor: { max: 50, seconds: 15 * MINUTE },
  },
  email: { email: { max: 3, seconds: HOUR }, visitor: { max: 5, seconds: HOUR } },
} satisfies Record<string, Record<string, Limit>>;

/**
 * Everyone who signs up can invite people, who then get an email with a business name
 * that the person chose. So this is also a limit on spam in our name.
 */
export const invitationLimits = {
  user: { max: 20, seconds: 24 * HOUR },
  business: { max: 20, seconds: 24 * HOUR },
} satisfies Record<string, Limit>;

/** Each link to Stripe's form is a call to Stripe, and the first one makes an account. */
export const onboardingLimit: Limit = { max: 20, seconds: 24 * HOUR };

/** One counter: what it is about, for whom, and how many are fine. */
export interface Counter extends Limit {
  name: string;
  /** An address, email or ID. Redis only gets a keyed hash of it. */
  who: string;
}
