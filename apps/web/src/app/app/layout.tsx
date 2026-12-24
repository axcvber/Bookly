import { DashboardMenu } from '@/components/dashboard/dashboard-menu';
import { requireBusiness } from '@/lib/session';

export const instant = false;

export default async function DashboardLayout({ children }: LayoutProps<'/app'>) {
  const { user, business } = await requireBusiness();
  return (
    <div className="min-h-dvh lg:flex">
      <DashboardMenu email={user.email} businesses={user.businesses} current={business} />
      <main className="min-w-0 flex-1 p-gutter-md lg:p-page-margin">{children}</main>
    </div>
  );
}
