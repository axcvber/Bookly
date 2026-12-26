// For the demos only: `@bookly/db/admin`. It connects as bookly_migrator, which
// owns the tables, so Row-Level Security does not apply. The API and worker never
// get that password, so it cannot work there.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client.js';

export interface DemoRecord {
  id: string;
  /** Who it is for. */
  name: string;
  tenantId: string;
  userIds: string[];
  createdAt: Date;
  expiresAt: Date;
}

export interface AdminDatabase {
  /** Throws a unique violation when the name is taken. */
  addDemo(demo: Omit<DemoRecord, 'id' | 'createdAt'>): Promise<DemoRecord>;
  /** The oldest first. */
  listDemos(): Promise<DemoRecord[]>;
  /**
   * Its own business, and others that its accounts created. Not those that also
   * have an owner from outside.
   */
  businessesOf(demo: DemoRecord): Promise<{ id: string; files: string[] }[]>;
  /** With everything that belongs to them. */
  deleteBusinesses(ids: string[]): Promise<void>;
  removeDemo(id: string): Promise<void>;
  disconnect(): Promise<void>;
}

export function openAdminDatabase(url: string): AdminDatabase {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 1 }) });
  return {
    addDemo: (data) => prisma.demo.create({ data }),
    listDemos: () => prisma.demo.findMany({ orderBy: { createdAt: 'asc' } }),
    async businessesOf({ tenantId, userIds }) {
      const tenants = await prisma.tenant.findMany({
        where: {
          OR: [
            { id: tenantId },
            {
              memberships: {
                some: { role: 'owner', userId: { in: userIds } },
                none: { role: 'owner', userId: { notIn: userIds } },
              },
            },
          ],
        },
        include: { staff: { select: { photoKey: true } } },
      });
      return tenants.map(({ id, logoKey, coverKey, staff }) => ({
        id,
        files: [logoKey, coverKey, ...staff.map(({ photoKey }) => photoKey)].filter(
          (key) => key !== null,
        ),
      }));
    },
    async deleteBusinesses(ids) {
      await prisma.tenant.deleteMany({ where: { id: { in: ids } } });
    },
    async removeDemo(id) {
      await prisma.demo.deleteMany({ where: { id } });
    },
    disconnect: () => prisma.$disconnect(),
  };
}
