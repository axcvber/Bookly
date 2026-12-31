import type { PolicySnapshot } from '@bookly/shared';

/** What an email says. The worker takes it from `ClaimedNotification` and adds links. */
export interface Business {
  name: string;
  timezone: string;
  address: string | null;
  phone: string | null;
  contactEmail: string | null;
  accentColor: string | null;
  logoUrl: string | null;
}

export interface AppointmentEmail {
  kind: 'appointment';
  type: 'confirmation' | 'reminder' | 'rescheduled' | 'cancelled';
  isForCustomer: boolean;
  appointmentId: string;
  /** Rises with every change. */
  version: number;
  startsAt: Date;
  endsAt: Date;
  priceMinor: number;
  /** The part of it that was paid online. */
  paidMinor: number;
  currency: string;
  service: string;
  staff: string;
  policies: PolicySnapshot;
  /** Only for the team. */
  customer: { name: string; phone: string | null; email: string | null } | null;
  /** To the appointment, the booking page or the calendar. Null if there is no use. */
  link: string | null;
}

export interface InvitationEmail {
  kind: 'invitation';
  role: 'owner' | 'admin' | 'staff';
  link: string;
}

export interface TimeOffEmail {
  kind: 'time_off';
  type: 'time_off_requested' | 'time_off_approved' | 'time_off_declined';
  staff: string;
  startsOn: string;
  endsOn: string;
  startMin: number | null;
  endMin: number | null;
  link: string;
}

export interface EmailContent {
  business: Business;
  content: AppointmentEmail | InvitationEmail | TimeOffEmail;
}

export interface Attachment {
  filename: string;
  contentType: string;
  content: string;
}

export interface WrittenEmail {
  subject: string;
  html: string;
  text: string;
  attachments: Attachment[];
}
