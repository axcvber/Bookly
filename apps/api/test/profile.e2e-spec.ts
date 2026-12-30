import { randomUUID } from 'node:crypto';
import type { Database } from '@bookly/db';
import { addTestAppointment } from '@bookly/db/testing';
import type { BusinessResponse, MeResponse, ProfileResponse } from '@bookly/shared';
import { DATABASE } from '../src/database/database.constants.js';
import { FilesService } from '../src/files/files.service.js';
import { startApi, type TestApi, type TestUser } from './api.js';
import { png } from './images.js';

let api: TestApi;
let owner: TestUser;
beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
});
afterAll(() => api.stop());
afterEach(() => vi.restoreAllMocks());

const unique = () => randomUUID().slice(0, 8);

async function newBusiness() {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: `Profile ${unique()}`, timezone: 'Europe/Copenhagen', currency: 'EUR' });
  const business = created.body as BusinessResponse;
  const path = `/businesses/${business.id}`;
  return {
    ...business,
    form: {
      name: business.name,
      slug: business.slug,
      timezone: business.timezone,
      currency: business.currency,
      accentColor: '',
      address: '',
      phone: '',
      contactEmail: '',
      country: '',
    },
    get: async () =>
      (await api.call('get', `${path}/profile`, owner.token)).body as ProfileResponse,
    update: (input: object) => api.call('patch', `${path}/profile`, owner.token).send(input),
    upload: (kind: string, file: Buffer, name = 'x.png') =>
      api.call('put', `${path}/images/${kind}`, owner.token).attach('file', file, name),
    remove: (kind: string) => api.call('delete', `${path}/images/${kind}`, owner.token),
  };
}

describe('the profile', () => {
  it('starts with what was entered when creating the business', async () => {
    const business = await newBusiness();
    const { id, name, slug, timezone, currency } = business;
    expect(await business.get()).toEqual({
      ...{ id, name, slug, timezone, currency },
      ...{ accentColor: null, address: null, phone: null, contactEmail: null, country: null },
      ...{ logoUrl: null, coverUrl: null },
    });
  });

  it('can be changed and emptied again', async () => {
    const business = await newBusiness();
    const input = {
      name: 'Atelier Nord',
      slug: `Nord-${unique()}`,
      timezone: 'Europe/Oslo',
      currency: 'NOK',
      accentColor: '#AB1234',
      address: ' Bredgade 42, København ',
      phone: '+45 12 34 56 78',
      contactEmail: 'Hello@Bookly.test',
      country: 'NO',
    };
    const response = await business.update(input);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      ...input,
      slug: input.slug.toLowerCase(),
      accentColor: '#ab1234',
      address: 'Bredgade 42, København',
      contactEmail: 'hello@bookly.test',
    });
    expect(await business.get()).toEqual(response.body);

    // Only spaces count as empty.
    const emptied = await business.update({ ...business.form, address: ' ', phone: '  ' });
    expect(emptied.status).toBe(200);
    expect(await business.get()).toMatchObject({ address: null, phone: null, accentColor: null });
  });

  it('records which fields changed, but not their contents', async () => {
    const business = await newBusiness();
    await business.update({ ...business.form, phone: '+45 12345678' });
    await business.update({ ...business.form, phone: '+45 12345678' });
    const entries = await api.db.withTenant(business.id, (tx) =>
      tx.auditLogEntry.findMany({ where: { action: 'business.profile_changed' } }),
    );
    expect(entries.map(({ data }) => data)).toEqual([{ fields: ['phone'] }]);
  });

  it.each([
    ['slug', 'Has Spaces'],
    ['slug', '-x'],
    ['slug', ''],
    ['slug', 'x'.repeat(61)],
    ['accentColor', 'red'],
    ['accentColor', '#fff'],
    ['accentColor', '#005136;}'],
    ['address', 'x'.repeat(201)],
    ['phone', 'call me'],
    ['phone', '12'],
    ['contactEmail', 'nobody'],
    ['name', ' '],
    ['timezone', 'Mars/Base'],
    ['currency', 'EURO'],
    ['country', 'no'],
    ['country', 'XX'],
  ])('refuses %s "%s"', async (field, value) => {
    const business = await newBusiness();
    const response = await business.update({ ...business.form, [field]: value });
    expect(response.status).toBe(400);
    expect((response.body as { issues: string[] }).issues[0]).toMatch(new RegExp(`^${field}: `));
  });

  it('cannot take the address of another business, not even at the same moment', async () => {
    const [a, b] = [await newBusiness(), await newBusiness()];
    const taken = await a.update({ ...a.form, slug: b.slug });
    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ code: 'SLUG_TAKEN' });
    expect((await a.get()).slug).toBe(a.slug);

    const slug = `race-${unique()}`;
    const answers = await Promise.all([
      a.update({ ...a.form, slug }),
      b.update({ ...b.form, slug }),
    ]);
    expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200, 409]));
  });
});

describe('images', () => {
  const exists = async (url: string | null) =>
    // A new address each time, so that no cache answers.
    (await fetch(`${url}?${randomUUID()}`)).status === 200;

  it('are stored, replaced and removed together with their files', async () => {
    const business = await newBusiness();
    const first = (await business.upload('logo', png())).body as ProfileResponse;
    expect(first.logoUrl).toContain(`/${business.id}/logo-`);
    const file = await fetch(first.logoUrl ?? '');
    expect(file.headers.get('content-type')).toBe('image/png');
    expect(file.headers.get('cache-control')).toContain('immutable');
    expect(Buffer.from(await file.arrayBuffer())).toEqual(png());

    const me = (await api.call('get', '/me', owner.token)).body as MeResponse;
    expect(me.businesses.find(({ id }) => id === business.id)?.logoUrl).toBe(first.logoUrl);

    const cover = (await business.upload('cover', png(3, 1))).body as ProfileResponse;
    expect(cover.logoUrl).toBe(first.logoUrl);
    const second = (await business.upload('logo', png(4, 4))).body as ProfileResponse;
    expect(second.logoUrl).not.toBe(first.logoUrl);
    expect(second.coverUrl).toBe(cover.coverUrl);
    expect(await exists(first.logoUrl)).toBe(false);

    const removed = (await business.remove('logo')).body as ProfileResponse;
    expect(removed).toMatchObject({ logoUrl: null, coverUrl: cover.coverUrl });
    expect(await exists(second.logoUrl)).toBe(false);
    expect((await business.remove('logo')).status).toBe(200);
    await business.remove('cover');
  });

  it.each([
    ['a script with the name of an image', Buffer.from('<script>alert(1)</script>'.repeat(9))],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')],
    ['an empty file', Buffer.alloc(0)],
    ['a huge picture in a small file', png(4097, 1)],
  ])('refuses %s', async (_name, file) => {
    const save = vi.spyOn(FilesService.prototype, 'save');
    const business = await newBusiness();
    const response = await business.upload('logo', file);
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'IMAGE_NOT_VALID' });
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a file that is too large, no file and an unknown kind', async () => {
    const business = await newBusiness();
    const large = await business.upload('logo', Buffer.alloc(900 * 1024 + 1));
    expect(large.status).toBe(413);
    expect(large.body).toMatchObject({ code: 'TOO_LARGE' });
    const path = `/businesses/${business.id}/images/logo`;
    expect((await api.call('put', path, owner.token)).status).toBe(400);
    expect((await business.upload('other', png())).status).toBe(400);
  });

  it('keeps the old image when the storage fails', async () => {
    const business = await newBusiness();
    const before = (await business.upload('logo', png())).body as ProfileResponse;
    vi.spyOn(FilesService.prototype, 'save').mockRejectedValue(new Error('storage is down'));
    expect((await business.upload('logo', png())).status).toBe(500);
    expect(await business.get()).toEqual(before);
    expect(await exists(before.logoUrl)).toBe(true);
    await business.remove('logo');
  });

  it('deletes the new file when the database fails', async () => {
    const business = await newBusiness();
    const save = vi.spyOn(FilesService.prototype, 'save');
    const remove = vi.spyOn(FilesService.prototype, 'remove');
    const files = api.app.get(FilesService);
    // Only after the guard has read the role from it.
    save.mockImplementationOnce(async (...args) => {
      await files.save(...args);
      vi.spyOn(api.app.get<Database>(DATABASE), 'withTenant').mockRejectedValue(new Error('down'));
    });
    expect((await business.upload('logo', png())).status).toBe(500);
    const key = save.mock.calls[0]?.[0] ?? '';
    expect(remove).toHaveBeenCalledWith(key);
    expect(await exists(files.urlOf(key))).toBe(false);
  });
});

describe('a business with appointments', () => {
  const hour = 3_600_000;

  /** With one that started this many hours ago and takes two. */
  async function withAppointment(hoursAgo: number, status: 'held' | 'confirmed' | 'cancelled') {
    const business = await newBusiness();
    const { id: tenantId } = business;
    const staff = await api.call('post', `/businesses/${tenantId}/staff`, owner.token).send({
      ...{ name: 'Maren', title: null, membershipId: null, serviceIds: [] },
    });
    const { id: staffId } = staff.body as { id: string };
    const startsAt = new Date(Date.now() - hoursAgo * hour);
    const endsAt = new Date(startsAt.getTime() + 2 * hour);
    const { id } = await addTestAppointment(api.db, {
      ...{ tenantId, staffId, status, startsAt, endsAt },
    });
    const appointment = () =>
      api.db.withTenant(tenantId, (tx) => tx.appointment.findUniqueOrThrow({ where: { id } }));
    return { ...business, appointment };
  }

  it.each([
    ['upcoming', -24, 'confirmed'],
    ['running', 1, 'confirmed'],
    ['held', -24, 'held'],
  ] as const)('keeps its time zone while one is %s', async (_name, hoursAgo, status) => {
    const { form, get, update } = await withAppointment(hoursAgo, status);
    const response = await update({ ...form, name: 'New', timezone: 'Europe/London' });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'HAS_UPCOMING_APPOINTMENTS' });
    expect(await get()).toMatchObject({ name: form.name, timezone: 'Europe/Copenhagen' });
    // Everything else can still change.
    expect((await update({ ...form, name: 'New' })).status).toBe(200);
  });

  it.each([
    ['over', 3, 'confirmed'],
    ['cancelled', -24, 'cancelled'],
  ] as const)('can change its time zone when all are %s', async (_name, hoursAgo, status) => {
    const { form, update } = await withAppointment(hoursAgo, status);
    const response = await update({ ...form, timezone: 'Europe/London' });
    expect(response.status).toBe(200);
  });

  it('is not held back by the appointments of others', async () => {
    await withAppointment(-24, 'confirmed');
    const { form, update } = await newBusiness();
    expect((await update({ ...form, timezone: 'Europe/London' })).status).toBe(200);
  });

  it('can change its currency, and what is booked keeps its price', async () => {
    const { form, update, appointment } = await withAppointment(-24, 'confirmed');
    const before = await appointment();
    expect((await update({ ...form, currency: 'JPY' })).status).toBe(200);
    expect(await appointment()).toEqual(before);
    expect(before).toMatchObject({ priceMinor: 8500, currency: 'EUR' });
  });
});
