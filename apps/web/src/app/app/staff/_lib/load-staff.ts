import 'server-only';
import {
  memberListResponseSchema,
  serviceListResponseSchema,
  staffListResponseSchema,
} from '@bookly/shared';
import { staffColor } from '@/components/calendar/staff-colors';
import { api } from '@/lib/auth/session';
import type { ArchivedMember, StaffChoices, StaffMember } from './types';

interface LoadedStaff {
  /** In the order of the calendar */
  active: StaffMember[];
  archived: ArchivedMember[];
  choices: StaffChoices;
}

export async function loadStaff(businessId: string): Promise<LoadedStaff> {
  const [{ staff }, list, { members }] = await Promise.all([
    api(`/businesses/${businessId}/staff`, { response: staffListResponseSchema }),
    api(`/businesses/${businessId}/services`, { response: serviceListResponseSchema }),
    api(`/businesses/${businessId}/members`, { response: memberListResponseSchema }),
  ]);
  const services = list.services
    .filter((service) => service.active)
    .map(({ id, name }) => ({ id, name }));
  return {
    active: staff
      .filter((person) => person.active)
      .map((person, index) => ({
        ...person,
        color: staffColor(index),
        services: services.filter(({ id }) => person.serviceIds.includes(id)),
      })),
    archived: staff
      .filter((person) => !person.active)
      .map(({ id, name, title, hasAppointments }) => ({
        ...{ id, name, title },
        canDelete: !hasAppointments,
      })),
    choices: {
      businessId,
      services,
      logins: members.map(({ id, email }) => ({
        id,
        email,
        staffId: staff.find(({ membershipId }) => membershipId === id)?.id ?? null,
      })),
    },
  };
}
