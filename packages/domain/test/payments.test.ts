import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  bookOnPage,
  cancelAppointment,
  disconnectPaymentAccount,
  eraseCustomer,
  getBookingPage,
  getPaymentPage,
  receivePayment,
  releaseHoldOnPage,
  savePaymentIntent,
  settleAppointment,
  updateService,
  type ReceivedPayment,
} from '../src/index.js';
import { at, cleanUp, db, linkSecret, minutesLater, newSalon, now } from './salon.js';

afterAll(cleanUp);

const code = (value: string) => ({ code: value });
const newIntent = () => `pi_${randomUUID().replaceAll('-', '')}`;

/** Someone has booked the service with a deposit, and Stripe knows about the payment. */
async function heldSalon() {
  const salon = await newSalon();
  const { tenantId } = salon;
  const { slug } = await db.withTenant(tenantId, (tx) => tx.tenant.findFirstOrThrow());
  const { input } = await salon.prepare({}, { status: 'held' });
  /** The same request again. */
  const repeat = () => bookOnPage(db, slug, input, { now, linkSecret });
  const { booked, payment } = await repeat();
  if (!payment) throw new Error('This booking has to be paid');
  const { id: paymentId } = payment;
  const stripePaymentIntentId = newIntent();
  await savePaymentIntent(db, payment, stripePaymentIntentId);
  const findPayment = () =>
    db.withTenant(tenantId, (tx) => tx.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  const { appointmentId } = await findPayment();
  const received: ReceivedPayment = {
    ...{ stripePaymentIntentId, stripeAccountId: salon.stripeAccountId },
    ...{ receivedMinor: 2000, currency: 'EUR' },
  };
  return {
    ...{ ...salon, slug, repeat, booked, payment, paymentId, appointmentId, findPayment },
    /** Stripe says that it was paid. */
    receive: (when = now, change: Partial<ReceivedPayment> = {}) =>
      receivePayment(db, { tenantId, paymentId, now: when }, { ...received, ...change }),
    received,
    page: (when = now) => getPaymentPage(db, slug, paymentId, when),
    status: async () => (await salon.find(appointmentId)).status,
    confirmations: () =>
      db.withTenant(tenantId, (tx) =>
        tx.notification.count({
          where: { appointmentId, type: 'confirmation', membershipId: null },
        }),
      ),
  };
}

describe('booking a service that is paid online', () => {
  it('holds the time and says what has to be paid to whom', async () => {
    const salon = await heldSalon();
    const appointment = await salon.find(salon.appointmentId);
    expect(appointment).toMatchObject({
      ...{ status: 'held', priceMinor: 8500, depositMinor: 2000 },
      holdExpiresAt: minutesLater(now, 10),
    });
    expect(await salon.findPayment()).toMatchObject({
      ...{ status: 'open', amountMinor: 2000, currency: 'EUR', paidAt: null },
      stripeAccountId: salon.stripeAccountId,
    });
    expect(await salon.times()).not.toContain('09:00');
    // No email before it is paid.
    expect(await salon.confirmations()).toBe(0);

    // The same request again starts nothing new, and later changes do not affect it.
    const payment = { mode: 'full' as const };
    await updateService(db, salon.actor, await salon.paidService(), { ...salon.haircut, payment });
    const again = await salon.repeat();
    expect(again).toEqual({ booked: salon.booked, payment: null });
    expect((await salon.page()).page).toMatchObject({ priceMinor: 8500, dueMinor: 2000 });
  });

  it('continues with the same payment when Stripe did not answer the first time', async () => {
    const salon = await newSalon();
    const { slug } = await db.withTenant(salon.tenantId, (tx) => tx.tenant.findFirstOrThrow());
    const { input } = await salon.prepare({}, { status: 'held' });
    const book = () => bookOnPage(db, slug, input, { now, linkSecret });
    const [first, second] = [await book(), await book()];
    expect(first.payment).toEqual(second.payment);
    expect(first.payment?.id).toBe(first.booked.paymentId);
    expect(await salon.all()).toHaveLength(1);
  });

  it('is refused when the customer saw another amount', async () => {
    const salon = await newSalon();
    const serviceId = await salon.paidService();
    for (const dueMinor of [0, 1999, 8500]) {
      const price = { minor: 8500, dueMinor, currency: 'EUR' };
      await expect(salon.book({ serviceId, price })).rejects.toMatchObject(code('PRICE_CHANGED'));
    }
    const price = { minor: 8500, dueMinor: 2000, currency: 'EUR' };
    await expect(salon.book({ price })).rejects.toMatchObject(code('PRICE_CHANGED'));
    expect(await salon.all()).toEqual([]);
  });

  it('is neither offered nor possible while Stripe is not ready', async () => {
    const { slug, setStripe, repeat, prepare, tenantId, serviceId, paidService } =
      await heldSalon();
    const paidId = await paidService();
    const services = async () =>
      (await getBookingPage(db, slug, now)).services.map(({ id, dueMinor }) => [id, dueMinor]);
    expect(await services()).toEqual([
      [serviceId, 0],
      [paidId, 2000],
    ]);
    const { input } = await prepare({ startsAt: at('11:00').toISOString() }, { status: 'held' });
    for (const status of ['restricted', null] as const) {
      await setStripe(status);
      expect(await services()).toEqual([[serviceId, 0]]);
      const blocked = bookOnPage(db, slug, input, { now, linkSecret });
      await expect(blocked).rejects.toMatchObject(code('PAYMENTS_NOT_READY'));
    }
    // What was already held can still be found.
    expect((await repeat()).booked.paymentId).not.toBeNull();
    expect(await db.withTenant(tenantId, (tx) => tx.payment.count())).toBe(1);
  });
});

describe('a payment', () => {
  it('confirms once, whatever Stripe sends again later', async () => {
    const salon = await heldSalon();
    expect((await salon.page()).state).toBe('open');
    const outcomes = await Promise.all([salon.receive(), salon.receive(), salon.receive()]);
    expect(outcomes).toEqual(['confirmed', 'confirmed', 'confirmed']);
    expect(await salon.status()).toBe('confirmed');
    expect(await salon.confirmations()).toBe(1);
    expect(await salon.findPayment()).toMatchObject({ status: 'paid', paidAt: now });
    expect((await salon.page()).state).toBe('booked');

    const { tenantId, appointmentId } = salon;
    await cancelAppointment(db, { tenantId, actor: 'customer', now }, appointmentId);
    expect(await salon.receive(minutesLater(now, 60))).toBe('confirmed');
    expect(await salon.status()).toBe('cancelled');
    expect((await salon.page()).state).toBe('closed');
    expect((await salon.events(appointmentId)).map(({ type }) => type)).toEqual([
      ...['created', 'confirmed', 'cancelled'],
    ]);
  });

  it('has to be exactly what was asked for', async () => {
    const salon = await heldSalon();
    for (const change of [
      { receivedMinor: 1999 },
      { receivedMinor: 2001 },
      { currency: 'USD' },
      { stripeAccountId: 'acct_other' },
      { stripePaymentIntentId: newIntent() },
    ]) {
      expect(await salon.receive(now, change)).toBe('different');
    }
    const { paymentId, received } = salon;
    const other = await newSalon();
    // Another business writes our payment into its own one at Stripe.
    const { tenantId } = other;
    expect(await receivePayment(db, { tenantId, paymentId, now }, received)).toBe('unknown');
    const unknown = { tenantId: randomUUID(), paymentId: randomUUID(), now };
    expect(await receivePayment(db, unknown, received)).toBe('unknown');
    expect(await salon.status()).toBe('held');
    expect((await salon.findPayment()).status).toBe('open');
  });

  it('that is late still books the time if it is free', async () => {
    const salon = await heldSalon();
    const { tenantId, appointmentId } = salon;
    const late = minutesLater(now, 11);
    expect((await salon.page(late)).state).toBe('expired');
    await settleAppointment(db, { tenantId, now: late }, appointmentId);
    expect(await salon.page(late)).toMatchObject({ state: 'expired', page: { expiresInSec: 0 } });
    expect(await salon.receive(late)).toBe('confirmed');
    expect((await salon.page(late)).state).toBe('booked');
  });

  it('that is late takes nothing from someone else, and says so', async () => {
    const salon = await heldSalon();
    const late = minutesLater(now, 11);
    const other = await salon.book({}, { now: late });
    expect(await salon.receive(late)).toBe('not_booked');
    expect(await salon.receive(late)).toBe('not_booked');
    expect((await salon.page(late)).state).toBe('not_booked');
    expect((await salon.findPayment()).status).toBe('paid');
    expect((await salon.find(other.id)).status).toBe('confirmed');
  });

  it('does not bring back what is over, or a customer who was erased', async () => {
    const over = await heldSalon();
    expect(await over.receive(at('09:00'))).toBe('not_booked');

    const salon = await heldSalon();
    const { tenantId, actor, appointmentId } = salon;
    const late = minutesLater(now, 11);
    const { customerId } = await salon.find(appointmentId);
    const eraser = { ...actor, role: 'owner' as const, now: late };
    await eraseCustomer(db, eraser, customerId);
    expect(await salon.receive(late)).toBe('not_booked');
    await settleAppointment(db, { tenantId, now: late }, appointmentId);
    expect(await salon.receive(late)).toBe('not_booked');
    expect(await salon.status()).toBe('expired');
  });

  it('that was started before Stripe was disconnected still counts', async () => {
    const salon = await heldSalon();
    await disconnectPaymentAccount(db, salon.actor);
    expect(await salon.receive()).toBe('confirmed');
  });
});

describe('giving the time back', () => {
  it('frees it at once, and is safe to repeat', async () => {
    const salon = await heldSalon();
    const release = () => releaseHoldOnPage(db, salon.slug, salon.paymentId, now);
    await release();
    await release();
    expect(await salon.status()).toBe('expired');
    expect(await salon.times()).toContain('09:00');
    expect(await salon.events(salon.appointmentId)).toHaveLength(2);
    expect((await salon.events(salon.appointmentId)).at(-1)?.actor).toBe('customer');
  });

  it('is no way to cancel what is paid, or something of another business', async () => {
    const [salon, other] = [await heldSalon(), await heldSalon()];
    const foreign = releaseHoldOnPage(db, other.slug, salon.paymentId, now);
    await expect(foreign).rejects.toMatchObject(code('PAYMENT_NOT_FOUND'));
    const page = getPaymentPage(db, other.slug, salon.paymentId, now);
    await expect(page).rejects.toMatchObject(code('PAYMENT_NOT_FOUND'));
    expect(await salon.status()).toBe('held');
    await salon.receive();
    await releaseHoldOnPage(db, salon.slug, salon.paymentId, now);
    expect(await salon.status()).toBe('confirmed');
  });
});
