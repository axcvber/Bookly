import { randomUUID } from 'node:crypto';
import { openTestDatabase } from '@bookly/db/testing';
import { weekdays, type BookingInput, type Policies } from '@bookly/shared';
import {
  createAppointment,
  createBusiness,
  createService,
  createStaff,
  findAvailability,
  setPolicies,
  setWeeklyHours,
  type BookingContext,
} from '../src/index.js';

export const database = openTestDatabase();
export const { db } = database;
const users: string[] = [];
export const cleanUp = () => database.cleanUp(users);

export const linkSecret = 'a secret that only the tests know';
/** Far away, so that a worker on the same database leaves these appointments alone. */
export const now = new Date('2098-06-02T08:00:00Z');
export const DAY = '2098-06-10';
export const at = (time: string, date = DAY) => new Date(`${date}T${time}:00Z`);
export const minutesLater = (moment: Date, minutes: number) =>
  new Date(moment.getTime() + minutes * 60_000);

/** `held` books the service that has to be paid online. */
export type BookingOptions = Partial<BookingContext> & { status?: 'held' | 'confirmed' };

/** Works every day from 09:00 to 12:00 and offers one service of an hour. */
export async function newSalon({
  staff = 1,
  timezone = 'UTC',
  buffer = 0,
  policies = {},
}: { staff?: number; timezone?: string; buffer?: number; policies?: Partial<Policies> } = {}) {
  const userId = await database.createUser();
  users.push(userId);
  const owner = { id: userId, email: 'owner@bookly.test' };
  const input = { name: 'Salon', timezone, currency: 'EUR' };
  const { id: tenantId } = await createBusiness(db, owner, input);
  const actor = { tenantId, userId };
  const allPolicies = {
    ...{ slotIntervalMin: 30 as const, minNoticeMin: 0, maxDaysAhead: 365 },
    ...{ freeCancellationMin: 1440, customersCanReschedule: true, keepsLatePayment: true },
    ...policies,
  };
  await setPolicies(db, actor, allPolicies);
  const haircut = {
    ...{ name: 'Haircut', description: null, categoryId: null, durationMin: 60 },
    ...{ bufferBeforeMin: 0, bufferAfterMin: buffer, priceMinor: 8500, currency: 'EUR' },
  };
  const { id: serviceId } = await createService(db, actor, haircut);
  const addStaff = async (serviceIds = [serviceId]) => {
    const person = { name: 'Maren', title: null, membershipId: null, serviceIds };
    const { id } = await createStaff(db, actor, person);
    const hours = weekdays.map((weekday) => ({ weekday, startMin: 540, endMin: 720 }));
    await setWeeklyHours(db, { ...actor, now }, id, hours);
    return id;
  };
  const staffIds: string[] = [];
  for (let index = 0; index < staff; index++) staffIds.push(await addStaff());
  // Also for a salon without staff, which the real switch refuses.
  await db.withTenant(tenantId, (tx) =>
    tx.tenant.update({ where: { id: tenantId }, data: { publishedAt: now } }),
  );
  const [staffId = ''] = staffIds;

  const request = (changes: Partial<BookingInput> = {}): BookingInput => ({
    ...{ serviceId, staffId, startsAt: at('09:00').toISOString() },
    customer: { name: 'Freja', email: `${randomUUID()}@bookly.test`, phone: null },
    price: { minor: 8500, dueMinor: 0, currency: 'EUR' },
    idempotencyKey: randomUUID(),
    ...changes,
  });
  const context = { tenantId, now, source: 'page', linkSecret } as const;

  const stripeAccountId = `acct_${randomUUID().replaceAll('-', '')}`;
  const setStripe = (status: 'ready' | 'restricted' | null) =>
    db.withTenant(tenantId, (tx) =>
      tx.tenant.update({
        where: { id: tenantId },
        data: {
          stripeAccountId: status && stripeAccountId,
          stripeAccountStatus: status === 'restricted' ? 'incomplete' : status,
          stripeCheckedAt: status && now,
        },
      }),
    );
  /** The same service with a deposit of 20, so that customers have to pay first. */
  let paid: Promise<string> | undefined;
  const paidService = () =>
    (paid ??= (async () => {
      await setStripe('ready');
      const payment = { mode: 'deposit' as const, depositMinor: 2000 };
      return (await createService(db, actor, { ...haircut, payment, staffIds })).id;
    })());
  const prepare = async (
    changes: Partial<BookingInput>,
    { status, ...other }: BookingOptions = {},
  ) => {
    const hold = status === 'held' && {
      serviceId: await paidService(),
      price: { minor: 8500, dueMinor: 2000, currency: 'EUR' },
    };
    return { context: { ...context, ...other }, input: request({ ...hold, ...changes }) };
  };
  return {
    ...{ tenantId, actor, serviceId, haircut, staffId, staffIds, addStaff, request, context },
    ...{ prepare, paidService, setStripe, stripeAccountId },
    policies: allPolicies,
    book: async (changes: Partial<BookingInput> = {}, options: BookingOptions = {}) => {
      const { context: used, input } = await prepare(changes, options);
      return createAppointment(db, used, input);
    },
    /** Start times in UTC on one day. */
    async times(changes: { staffId?: string | null; now?: Date; date?: string } = {}) {
      const { date = DAY, ...rest } = changes;
      const query = { tenantId, serviceId, staffId, from: date, to: date, now, ...rest };
      const slots = await findAvailability(db, query);
      return slots.map(({ startsAt }) => startsAt.toISOString().slice(11, 16));
    },
    find: (id: string) =>
      db.withTenant(tenantId, (tx) => tx.appointment.findUniqueOrThrow({ where: { id } })),
    all: () => db.withTenant(tenantId, (tx) => tx.appointment.findMany()),
    customers: () => db.withTenant(tenantId, (tx) => tx.customer.findMany()),
    events: async (appointmentId: string) =>
      (
        await db.withTenant(tenantId, (tx) =>
          tx.appointmentEvent.findMany({
            where: { appointmentId },
            orderBy: [{ createdAt: 'asc' }],
          }),
        )
      ).map(({ type, actor: who, data }) => ({ type, actor: who, data })),
  };
}
