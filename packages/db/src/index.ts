// The whole public API. PrismaClient and the generated client stay private, so
// withTenant() is the only way to reach tenant tables.
export {
  createDatabase,
  isForeignKeyViolation,
  isUniqueViolation,
  type Database,
  type DatabaseOptions,
  type InvitationRef,
  type TenantTx,
  type UserMembership,
} from './database.js';
export type { MemberRole } from './generated/enums.js';
