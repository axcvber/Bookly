import type { AppointmentStatus } from '@/components/calendar/appointment-block';

/** Everything is written on the server, in the time zone of the business. */
export interface CustomerItem {
  id: string;
  name: string;
  /** Such as "+45 28 41 90 12 · signe@example.com" */
  contact: string;
  /** Such as "Next: Tue 5 January, 10:15" */
  visit: string;
  noShows: number;
}

export interface CustomerPage {
  customers: CustomerItem[];
  hasMore: boolean;
}

export interface HistoryItem {
  id: string;
  status: AppointmentStatus;
  /** Such as "Tue 5 January, 10:15–11:00" */
  when: string;
  /** Such as "Haircut with Maren · €85" */
  what: string;
  /** That day in the calendar. */
  href: string;
}

export interface CustomerDetails {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  /** Such as "28 December 2026" */
  since: string;
  counts: { appointments: number; cancelled: number; noShows: number };
  upcoming: HistoryItem[];
  past: HistoryItem[];
  hasMorePast: boolean;
}
