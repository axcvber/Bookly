import { randomUUID } from 'node:crypto';
import {
  dateIn,
  weekdayOf,
  type HolidayListResponse,
  type ProfileResponse,
  type ScheduleResponse,
  type ServiceListResponse,
  type StaffListResponse,
  type TimeOffRequestListResponse,
} from '@bookly/shared';
import { createSampleBusiness } from '../src/demos/sample-business.js';
import { FilesService } from '../src/files/files.service.js';
import { startApi, type TestApi, type TestUser } from './api.js';

let api: TestApi;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());

// Every weekday, because the dates in it depend on the day of issue.
it.each(['2098-12-28', '2098-12-31', '2099-01-04'])(
  'fills every page of the dashboard when issued on %s',
  async (date) => {
    const [owner, admin, staff] = [await api.signUp(), await api.signUp(), await api.signUp()];
    const id = randomUUID();
    const files = api.app.get(FilesService);
    await createSampleBusiness(
      { db: api.db, files, linkSecret: 'only-for-tests'.repeat(3) },
      { id, people: { owner, admin, staff }, now: new Date(`${date}T12:00:00Z`) },
    );
    const get = async <T>(path: string, user: TestUser = owner) => {
      const response = await api.call('get', `/businesses/${id}${path}`, user.token);
      expect(response.status).toBe(200);
      return response.body as T;
    };

    const profile = await get<ProfileResponse>('/profile');
    expect(profile).toMatchObject({ name: 'Atelier Nord', currency: 'EUR' });
    const { services, categories } = await get<ServiceListResponse>('/services', admin);
    expect(categories.map(({ name }) => name)).toEqual(['Hair', 'Treatments']);
    expect(services.filter(({ active }) => active)).toHaveLength(5);
    expect(services.filter(({ active }) => !active)).toHaveLength(1);
    const people = (await get<StaffListResponse>('/staff')).staff;
    expect(people).toHaveLength(4);
    expect(people.every(({ hasHours, serviceIds }) => hasHours && serviceIds.length > 0)).toBe(
      true,
    );
    const images = [profile.coverUrl, ...people.map(({ photoUrl }) => photoUrl)];
    for (const url of images) expect((await fetch(url ?? '')).status).toBe(200);

    const { requests } = await get<TimeOffRequestListResponse>('/time-off/requests');
    expect(requests).toMatchObject([{ staffName: 'Maren Lindholm', startMin: 840 }]);
    expect((await get<HolidayListResponse>('/holidays')).holidays).toHaveLength(1);
    // Maren sees her own schedule.
    const own = await get<ScheduleResponse>(`/staff/${people[0]?.id}/schedule`, staff);
    expect(own.overrides).toHaveLength(1);
    expect(own.timeOff.map(({ status }) => status).toSorted()).toEqual(['approved', 'pending']);

    const now = new Date(`${date}T12:00:00Z`);
    const appointments = await api.db.withTenant(id, (tx) =>
      tx.appointment.findMany({ include: { customer: true } }),
    );
    const count = (status: string) => appointments.filter((row) => row.status === status).length;
    // Today has four and a cancelled one, except on Sundays, when nobody works.
    const isSunday = weekdayOf(date) === 7;
    expect(count('completed') + count('confirmed')).toBe(isSunday ? 15 : 19);
    expect(count('cancelled')).toBe(isSunday ? 2 : 3);
    // One did not come, and one was booked by phone.
    expect(count('no_show')).toBe(1);
    expect(appointments).toHaveLength(isSunday ? 18 : 23);
    const todays = appointments.filter(
      ({ startsAt }) => dateIn('Europe/Copenhagen', startsAt) === date,
    );
    expect(todays).toHaveLength(isSunday ? 0 : 5);
    for (const { status, endsAt } of appointments) {
      if (status === 'completed') expect(endsAt.getTime()).toBeLessThanOrEqual(now.getTime());
      if (status === 'confirmed') expect(endsAt.getTime()).toBeGreaterThan(now.getTime());
    }
    // Most of them came more than once.
    expect(new Set(appointments.map((row) => row.customerId)).size).toBe(10);

    // The test database forgets the business, but not the storage its files.
    for (const url of images)
      await files.remove(new URL(url ?? '').pathname.split('/').slice(-2).join('/'));
  },
);
