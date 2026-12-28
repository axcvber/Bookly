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
  type InvitationRef,
  type NotificationRef,
  type TenantTx,
  type UserMembership,
} from './database.js';
export type { Appointment, Invitation, TimeOff } from './generated/client.js';
export type {
  AppointmentSource,
  AppointmentStatus,
  MemberRole,
  NotificationType,
} from './generated/enums.js';
