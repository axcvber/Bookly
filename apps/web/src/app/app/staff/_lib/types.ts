import type { OverrideResponse, StaffResponse, TimeOffResponse, WeeklyShift } from '@bookly/shared';
import type { OverlapList } from '@/components/schedule/overlap-dialog';
import type { StaffColor } from '@/components/calendar/staff-colors';

export interface StaffMember extends StaffResponse {
  color: StaffColor;
  /** What they offer, without archived services */
  services: ServiceChoice[];
}

export interface ArchivedMember {
  id: string;
  name: string;
  title: string | null;
  /** Only who never had an appointment */
  canDelete: boolean;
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

export interface OverrideItem extends OverrideResponse {
  /** Such as "Thu 24 December" */
  days: string;
  /** Such as "09:00–13:00". Empty for a free day. */
  times: string;
}

/** Also a holiday of the whole business. */
export interface TimeOffItem extends TimeOffResponse {
  /** Such as "28 – 30 December" */
  days: string;
  /** Such as "3 days" or "14:00–16:00" */
  length: string;
}

export interface TimeOffRequest extends TimeOffItem {
  staffId: string;
  staffName: string;
}

export interface Schedule {
  /** Where the business is, such as 2026-12-28 */
  today: string;
  hours: WeeklyShift[];
  overrides: OverrideItem[];
  timeOff: TimeOffItem[];
  holidays: TimeOffItem[];
}

/** Empty when it was saved. */
export interface ScheduleResult {
  error?: string;
  /** Nothing was saved yet: ask first. */
  overlaps?: OverlapList;
}
