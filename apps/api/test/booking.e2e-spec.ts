import { randomUUID } from 'node:crypto';
import {
  addDays,
  countDays,
  dateIn,
  weekdays,
  type AvailabilityResponse,
  type BookedResponse,
  type BookingPageResponse,
  type BusinessResponse,
  type ServiceResponse,
  type StaffResponse,
} from '@bookly/shared';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
});
afterAll(() => api.stop());

const timezone = 'Europe/Copenhagen';
const today = () => dateIn(timezone, new Date());
/** Far enough away for every notice. */
const soon = () => addDays(today(), 7);
const haircut = {
  ...{ name: 'Haircut', categoryId: null, description: 'With a wash.', durationMin: 45 },
  ...{ bufferBeforeMin: 0, bufferAfterMin: 15, priceMinor: 8500, currency: 'EUR' },
};

/** With one service, and staff who work every day from 09:00 to 12:00. */
async function newBusiness(staffNames = ['Maren']) {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: `Booking ${randomUUID().slice(0, 8)}`, timezone, currency: 'EUR' });
  const { id, slug, name } = created.body as BusinessResponse;
  const send = async <T>(method: HttpMethod, path: string, body?: object) => {
    const call = api.call(method, `/businesses/${id}${path}`, owner.token);
    const response = await (body ? call.send(body) : call);
    expect(response.status).toBeLessThan(300);
    return response.body as T;
  };
  const { id: serviceId } = await send<ServiceResponse>('post', '/services', haircut);
  const addStaff = async (staffName: string, serviceIds = [serviceId]) => {
    const person = { name: staffName, title: null, membershipId: null, serviceIds };
    const { id: staffId } = await send<StaffResponse>('post', '/staff', person);
    const hours = weekdays.map((weekday) => ({ weekday, startMin: 540, endMin: 720 }));
    await send('put', `/staff/${staffId}/hours`, { hours });
    return staffId;
  };
  const staffIds: string[] = [];
  for (const staffName of staffNames) staffIds.push(await addStaff(staffName));
  await send('put', '/published', { isPublished: true });
  const path = `/public/businesses/${slug}`;
  const times = (query: Record<string, string> = {}) =>
    api
      .call('get', `${path}/availability`)
      .query({ serviceId, from: soon(), to: soon(), ...query });
  const [first = ''] = ((await times()).body as AvailabilityResponse).times;
  const booking = {
    ...{ serviceId, staffId: staffIds[0] ?? null, startsAt: first },
    customer: { name: 'Freja', email: 'freja@bookly.test', phone: null },
    price: { minor: 8500, currency: 'EUR' },
  };
  return {
    ...{ id, slug, name, path, serviceId, staffIds, send, addStaff, times, booking },
    page: async () => (await api.call('get', path)).body as BookingPageResponse,
    book: (changes: object = {}) =>
      api
        .call('post', `${path}/appointments`)
        .send({ ...booking, idempotencyKey: randomUUID(), ...changes }),
    stored: () =>
      api.db.withTenant(id, (tx) => tx.appointment.findMany({ include: { customer: true } })),
  };
}

describe('the booking page', () => {
  it('shows exactly what is public, without a login', async () => {
    const business = await newBusiness(['Maren', 'Soren']);
    const { serviceId, staffIds } = business;
    // The whole answer, so that nothing private can slip in unnoticed.
    expect(await business.page()).toEqual({
      ...{ name: business.name, slug: business.slug, address: null, phone: null },
      ...{ contactEmail: null, accentColor: null, logoUrl: null, coverUrl: null },
      ...{ timezone, currency: 'EUR', today: today(), lastDay: addDays(today(), 60) },
      policies: { freeCancellationMin: 1440, customersCanReschedule: true, keepsLatePayment: true },
      categories: [],
      services: [
        {
          ...{ id: serviceId, categoryId: null, name: 'Haircut', description: 'With a wash.' },
          ...{ durationMin: 45, priceMinor: 8500, dueMinor: 0, staffIds },
        },
      ],
      staff: [
        { id: staffIds[0], name: 'Maren', title: null, photoUrl: null },
        { id: staffIds[1], name: 'Soren', title: null, photoUrl: null },
      ],
    });
  });

  it('leaves out what cannot be booked', async () => {
    const { send, addStaff, page, staffIds, serviceId } = await newBusiness(['A', 'B', 'C']);
    const [archived = '', offline = '', bookable = ''] = staffIds;
    await send('post', `/staff/${archived}/archive`);
    await send('put', `/staff/${offline}/bookable`, { bookable: false });
    await addStaff('Offers nothing', []);
    const category = await send<{ id: string }>('post', '/service-categories', { name: 'Empty' });
    // Nobody offers it.
    await send('post', '/services', { ...haircut, categoryId: category.id, staffIds: [] });
    const old = await send<ServiceResponse>('post', '/services', {
      ...{ ...haircut, staffIds: [bookable] },
    });
    await send('post', `/services/${old.id}/archive`);
    const { services, staff, categories } = await page();
    expect(services.map(({ id, staffIds: ids }) => [id, ids])).toEqual([[serviceId, [bookable]]]);
    expect(staff.map(({ id }) => id)).toEqual([bookable]);
    expect(categories).toEqual([]);
  });

  it.each(['no-such-business', 'UPPER_case', '%00', 'a'.repeat(300)])(
    'is not found for the address %j',
    async (slug) => {
      const path = `/public/businesses/${slug}`;
      const query = { serviceId: randomUUID(), from: soon(), to: soon() };
      const { booking } = await newBusiness();
      const body = { ...booking, idempotencyKey: randomUUID() };
      for (const response of [
        await api.call('get', path),
        await api.call('get', `${path}/availability`).query(query),
        await api.call('post', `${path}/appointments`).send(body),
      ]) {
        expect(response.status).toBe(404);
        expect(response.body).toMatchObject({ code: 'BUSINESS_NOT_FOUND' });
      }
    },
  );
});

describe('the free times', () => {
  it('are start times in UTC, for one person or for anyone', async () => {
    const { times, book, staffIds } = await newBusiness(['Maren', 'Soren']);
    const all = (await times()).body as AvailabilityResponse;
    expect(all.nextDate).toBeNull();
    // 09:00 to 11:00, every 15 minutes.
    expect(all.times).toHaveLength(9);
    expect(dateIn(timezone, new Date(all.times[0] ?? ''))).toBe(soon());
    await book();
    expect((await times()).body).toEqual(all);
    const own = (await times({ staffId: staffIds[0] ?? '' })).body as AvailabilityResponse;
    expect(own.times).toEqual(all.times.slice(4));
  });

  it('say which date is next when there are none, or that there is none', async () => {
    const { times, send, staffIds } = await newBusiness();
    const [staffId = ''] = staffIds;
    const day = { startMin: null, endMin: null, reason: null };
    await send('post', `/staff/${staffId}/time-off`, {
      ...{ ...day, startsOn: soon(), endsOn: addDays(soon(), 29) },
    });
    expect((await times()).body).toEqual({ times: [], nextDate: addDays(soon(), 30) });
    const past = { from: addDays(today(), -9), to: addDays(today(), -8) };
    const { nextDate } = (await times(past)).body as AvailabilityResponse;
    expect(countDays(today(), nextDate ?? '')).toBeLessThanOrEqual(2);
    await send('put', `/staff/${staffId}/hours`, { hours: [] });
    expect((await times()).body).toEqual({ times: [], nextDate: null });
  });

  it.each([
    ['serviceId', { serviceId: 'haircut' }],
    ['staffId', { staffId: 'anyone' }],
    ['from', { from: 'today' }],
    ['to', { from: '2027-01-04', to: '2027-01-18' }],
    ['to', { from: '2027-01-04', to: '2027-01-03' }],
  ])('need a valid %s', async (field, query) => {
    const { times } = await newBusiness();
    const response = await times(query);
    expect(response.status).toBe(400);
    expect((response.body as { issues: string[] }).issues[0]).toMatch(new RegExp(`^${field}`));
  });

  it('do not exist for a service of another business', async () => {
    const [one, two] = [await newBusiness(), await newBusiness()];
    const response = await one.times({ serviceId: two.serviceId });
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'SERVICE_NOT_FOUND' });
  });
});

describe('booking', () => {
  it('answers what was booked, and nothing internal', async () => {
    const { book, booking, stored, staffIds } = await newBusiness();
    const response = await book({
      customer: { name: ' Freja Lund ', email: 'Freja@Bookly.test', phone: '' },
      // Not up to the customer.
      ...{ status: 'held', source: 'dashboard', tenantId: randomUUID() },
    });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      startsAt: booking.startsAt,
      endsAt: new Date(Date.parse(booking.startsAt) + 45 * 60_000).toISOString(),
      ...{ service: 'Haircut', staff: { name: 'Maren', photoUrl: null } },
      ...{ priceMinor: 8500, currency: 'EUR', paymentId: null },
      manageToken: expect.stringMatching(/^[\w-]{43}$/) as string,
    } satisfies BookedResponse);
    expect(await stored()).toMatchObject([
      {
        ...{ status: 'confirmed', source: 'page', staffId: staffIds[0] },
        customer: { name: 'Freja Lund', email: 'freja@bookly.test', phone: null },
      },
    ]);
  });

  it.each([
    ['customer.name', { customer: { name: ' ', email: 'a@bookly.test', phone: null } }],
    ['customer.email', { customer: { name: 'A', email: 'a@', phone: null } }],
    ['customer.phone', { customer: { name: 'A', email: 'a@bookly.test', phone: 'call me' } }],
    ['startsAt', { startsAt: 'tomorrow' }],
    ['price', { price: undefined }],
    ['price.dueMinor', { price: { minor: 8500, dueMinor: -1, currency: 'EUR' } }],
    ['idempotencyKey', { idempotencyKey: undefined }],
  ])('refuses a wrong %s', async (field, changes) => {
    const { book, stored } = await newBusiness();
    const response = await book(changes);
    expect(response.status).toBe(400);
    expect((response.body as { issues: string[] }).issues[0]).toMatch(new RegExp(`^${field}`));
    expect(await stored()).toEqual([]);
  });

  it('refuses a price that is no longer right, and one in another currency', async () => {
    const { book, send, serviceId, stored } = await newBusiness();
    await send('patch', `/services/${serviceId}`, { ...haircut, priceMinor: 9000 });
    for (const price of [
      { minor: 8500, currency: 'EUR' },
      { minor: 9000, currency: 'JPY' },
    ]) {
      const response = await book({ price });
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'PRICE_CHANGED' });
    }
    expect(await stored()).toEqual([]);
    expect((await book({ price: { minor: 9000, currency: 'EUR' } })).status).toBe(201);
  });

  it('answers the same request the same way, also after the price changed', async () => {
    const { book, send, serviceId, stored } = await newBusiness();
    const idempotencyKey = randomUUID();
    const first = await book({ idempotencyKey });
    await send('patch', `/services/${serviceId}`, { ...haircut, priceMinor: 9000 });
    const again = await book({ idempotencyKey });
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(await stored()).toHaveLength(1);
  });

  it('gives one time to one of 100 requests at the same moment', async () => {
    const { book, stored } = await newBusiness();
    const answers = await Promise.all(
      Array.from({ length: 100 }, (_, index) =>
        book({ customer: { name: 'A', email: `a${index}@bookly.test`, phone: null } }),
      ),
    );
    const counts = new Map<string, number>();
    for (const { status, body } of answers) {
      const answer = `${status} ${(body as { code?: string }).code ?? ''}`.trim();
      counts.set(answer, (counts.get(answer) ?? 0) + 1);
    }
    expect(Object.fromEntries(counts)).toEqual({ '201': 1, '409 SLOT_TAKEN': 99 });
    expect(await stored()).toHaveLength(1);
  });
});

describe('switching online booking off', () => {
  it('hides everything that can be booked, except in the preview', async () => {
    const { id, name, slug, page, times, book, send, serviceId } = await newBusiness();
    const before = await page();
    const freeTimes: unknown = (await times()).body;
    expect(await send('put', '/published', { isPublished: false })).toEqual({
      ...{ isPublished: false, hasServices: true, hasStaff: true },
    });
    expect(await page()).toEqual({ ...before, categories: [], services: [], staff: [] });
    expect(await page()).toMatchObject({ name, slug });
    for (const response of [await times(), await book()]) {
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'ONLINE_BOOKING_OFF' });
    }
    expect(await send('get', '/booking-page')).toEqual(before);
    const query = new URLSearchParams({ serviceId, from: soon(), to: soon() });
    const preview = `/booking-page/availability?${query}`;
    expect(await send('get', preview)).toEqual(freeTimes);

    const wrong = await api.call('put', `/businesses/${id}/published`, owner.token).send({});
    expect(wrong.status).toBe(400);
    await send('put', '/published', { isPublished: true });
    expect((await book()).status).toBe(201);
  });

  it('is how a new business starts, until something can be booked', async () => {
    const created = await api
      .call('post', '/businesses', owner.token)
      .send({ name: 'New', timezone, currency: 'EUR' });
    const { id } = created.body as BusinessResponse;
    const setup = await api.call('get', `/businesses/${id}/setup`, owner.token);
    expect(setup.body).toEqual({ isPublished: false, hasServices: false, hasStaff: false });
    const publish = await api
      .call('put', `/businesses/${id}/published`, owner.token)
      .send({ isPublished: true });
    expect(publish.status).toBe(409);
    expect(publish.body).toMatchObject({ code: 'SETUP_INCOMPLETE' });
  });
});
