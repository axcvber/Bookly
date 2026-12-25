import type { StaffResponse } from '@bookly/shared';
import type { StaffColor } from '@/components/calendar/staff-colors';

export interface StaffMember extends StaffResponse {
  color: StaffColor;
  /** What they offer, without archived services */
  services: ServiceChoice[];
}

export interface ServiceChoice {
  id: string;
  name: string;
}

/** Someone on the team, who signs in. */
export interface LoginChoice {
  id: string;
  email: string;
  /** Whose login it is already */
  staffId: string | null;
}

/** What the form needs, next to the person. */
export interface StaffChoices {
  businessId: string;
  services: ServiceChoice[];
  logins: LoginChoice[];
}
