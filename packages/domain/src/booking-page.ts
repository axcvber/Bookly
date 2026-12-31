import type { Database } from '@bookly/db';
import {
  addDays,
  dateIn,
  dueOnline,
  policySnapshotSchema,
  slugSchema,
  type AvailabilityInput,
  type AvailabilityResponse,
  type BookedResponse,
  type BookingInput,
  type BookingPageResponse,
} from '@bookly/shared';
import { createAppointment } from './appointments.js';
import { findAvailability, findBusiness, type BookingBusiness } from './availability.js';
import { DomainError } from './errors.js';
import { manageToken } from './link-token.js';
import type { PaymentToStart } from './payments.js';
import { takesPayments } from './payment-account.js';
import { onlineBookingOff } from './publishing.js';

// What people without a login can see and do. Only the address of the page says
// which business it is.

type Photo = { photoKey: string | null };
export type BookingPage = Omit<BookingPageResponse, 'logoUrl' | 'coverUrl' | 'staff'> & {
  logoKey: string | null;
  coverKey: string | null;
  staff: (Omit<BookingPageResponse['staff'][number], 'photoUrl'> & Photo)[];
};
export type Booked = Omit<BookedResponse, 'staff'> & { staff: { name: string } & Photo };

/** The same answer for an unknown address and one that cannot exist. */
export async function findBusinessBySlug(db: Database, slug: string): Promise<string> {
  const valid = slugSchema.safeParse(slug).data;
  const tenantId = valid && (await db.findTenantIdBySlug(valid));
  if (!tenantId) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  return tenantId;
}

/** What customers see. Without services while online booking is off. */
export async function getBookingPage(db: Database, slug: string, now: Date): Promise<BookingPage> {
  const tenantId = await findBusinessBySlug(db, slug);
  const { isPublished, page } = await readBookingPage(db, tenantId, now);
  return isPublished ? page : { ...page, categories: [], services: [], staff: [] };
}

/** The same page for the people of the business, also before it is published. */
export const previewBookingPage = async (db: Database, tenantId: string, now: Date) =>
  (await readBookingPage(db, tenantId, now)).page;

async function readBookingPage(
  db: Database,
  tenantId: string,
  now: Date,
): Promise<{ isPublished: boolean; page: BookingPage }> {
  const inOrder = [{ position: 'asc' as const }, { id: 'asc' as const }];
  return db.withTenant(tenantId, async (tx) => {
    const business = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const staff = await tx.staff.findMany({
      where: { tenantId, active: true, bookable: true },
      orderBy: inOrder,
      include: { services: true },
    });
    const all = await tx.service.findMany({ where: { tenantId, active: true }, orderBy: inOrder });
    const services = all
      // Never offered without the payment that the business asks for.
      .filter((service) => dueOnline(service) === 0 || takesPayments(business))
      .map((service) => ({
        ...service,
        staffIds: staff
          .filter((person) => person.services.some(({ serviceId }) => serviceId === service.id))
          .map(({ id }) => id),
      }))
      .filter(({ staffIds }) => staffIds.length > 0);
    const categories = await tx.serviceCategory.findMany({
      where: { tenantId, id: { in: services.flatMap(({ categoryId }) => categoryId ?? []) } },
      orderBy: inOrder,
    });
    const { name, address, phone, contactEmail, accentColor, logoKey, coverKey } = business;
    const { timezone, currency } = business;
    const today = dateIn(timezone, now);
    const page = {
      ...{ name, slug: business.slug, address, phone, contactEmail, accentColor },
      ...{ logoKey, coverKey, timezone, currency },
      policies: policySnapshotSchema.parse(business),
      ...{ today, lastDay: addDays(today, business.maxDaysAhead) },
      categories: categories.map((category) => ({ id: category.id, name: category.name })),
      services: services.map((service) => ({
        ...{ id: service.id, categoryId: service.categoryId, name: service.name },
        ...{ description: service.description, durationMin: service.durationMin },
        ...{ priceMinor: service.priceMinor, dueMinor: dueOnline(service) },
        staffIds: service.staffIds,
      })),
      staff: staff
        .filter(({ id }) => services.some(({ staffIds }) => staffIds.includes(id)))
        .map(({ id, name, title, photoKey }) => ({ id, name, title, photoKey })),
    };
    return { isPublished: business.publishedAt !== null, page };
  });
}

export async function findTimes(
  db: Database,
  slug: string,
  input: AvailabilityInput,
  now: Date,
): Promise<AvailabilityResponse> {
  const tenantId = await findBusinessBySlug(db, slug);
  const { publishedAt } = await db.withTenant(tenantId, (tx) => findBusiness(tx, tenantId));
  if (!publishedAt) throw onlineBookingOff();
  return previewTimes(db, tenantId, input, now);
}

/** The same times for the people of the business, also before it is published. */
export async function previewTimes(
  db: Database,
  tenantId: string,
  { serviceId, staffId = undefined, from, to }: AvailabilityInput,
  now: Date,
): Promise<AvailabilityResponse> {
  const query = { tenantId, serviceId, staffId: staffId ?? null, now };
  return findTimesOrNext(
    async (days) =>
      (await findAvailability(db, { ...query, ...days })).map(({ startsAt }) => startsAt),
    {
      ...{ from, to, now },
      getBusiness: () => db.withTenant(tenantId, (tx) => findBusiness(tx, tenantId)),
    },
  );
}

const SEARCH_DAYS = 14;

interface Days {
  from: string;
  to: string;
}

/** The free times of these days. If there are none, the next date that has some. */
export async function findTimesOrNext(
  find: (days: Days) => Promise<Date[]>,
  { getBusiness, from, to, now }: Days & { getBusiness: () => Promise<BookingBusiness>; now: Date },
): Promise<AvailabilityResponse> {
  const times = await find({ from, to });
  if (times.length > 0) {
    return { times: times.map((time) => time.toISOString()), nextDate: null };
  }
  const { timezone, maxDaysAhead } = await getBusiness();
  const today = dateIn(timezone, now);
  const lastDay = addDays(today, maxDaysAhead);
  let start = addDays(to, 1);
  if (start < today) start = today;
  // Most of the time the first step finds something.
  while (start <= lastDay) {
    const end = addDays(start, SEARCH_DAYS - 1);
    const [next] = await find({ from: start, to: end });
    if (next) return { times: [], nextDate: dateIn(timezone, next) };
    start = addDays(end, 1);
  }
  return { times: [], nextDate: null };
}

/** Booked at once, or held until the customer has paid online. */
export async function bookOnPage(
  db: Database,
  slug: string,
  input: BookingInput,
  { now, linkSecret }: { now: Date; linkSecret: string },
): Promise<{ booked: Booked; payment: PaymentToStart | null }> {
  const tenantId = await findBusinessBySlug(db, slug);
  const context = { tenantId, now, linkSecret, source: 'page' } as const;
  const appointment = await createAppointment(db, context, input);
  const { service, staff, payment } = await db.withTenant(tenantId, (tx) =>
    tx.appointment.findUniqueOrThrow({
      where: { id: appointment.id },
      select: {
        service: { select: { name: true } },
        staff: { select: { name: true, photoKey: true } },
        payment: true,
      },
    }),
  );
  const { startsAt, endsAt, priceMinor, currency } = appointment;
  const booked = {
    ...{ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), priceMinor, currency },
    ...{ service: service.name, staff, manageToken: manageToken(linkSecret, appointment.id) },
    paymentId: payment?.id ?? null,
  };
  // A repeated request can find a hold that is over.
  const isWaiting = appointment.status === 'held' && !payment?.stripePaymentIntentId;
  return { booked, payment: isWaiting ? payment : null };
}
