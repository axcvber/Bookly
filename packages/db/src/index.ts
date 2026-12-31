// The whole public API. PrismaClient and the generated client stay private, so
// withTenant() is the only way to reach tenant tables.
export {
  createDatabase,
  isBusy,
  isForeignKeyViolation,
  isOverlapViolation,
  isUniqueViolation,
  type Database,
  type DatabaseOptions,
  type AppointmentRef,
  type ClaimedStripeEvent,
  type InvitationRef,
  type NotificationRef,
  type StripeEventRef,
  type StripeEventResult,
  type TenantTx,
  type UserMembership,
} from './database.js';
export type { Appointment, Invitation, Payment, Service, TimeOff } from './generated/client.js';
export type {
  AppointmentSource,
  AppointmentStatus,
  MemberRole,
  NotificationType,
  PaymentAccountStatus,
  StripeEventSource,
} from './generated/enums.js';
