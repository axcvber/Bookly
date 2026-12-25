import type { BusinessResponse } from '@bookly/shared';
import { DashboardMenu, type MenuBusiness } from '@/components/dashboard/dashboard-menu';
import { requireBusiness } from '@/lib/session';

export const instant = false;

/** Only what the menu shows, because all of it is sent to the browser. */
const forMenu = ({ id, name, role, logoUrl }: BusinessResponse): MenuBusiness => ({
  ...{ id, name, role, logoUrl },
});

export default async function DashboardLayout({ children }: LayoutProps<'/app'>) {
  const { user, business } = await requireBusiness();
  return (
    <div className="min-h-dvh lg:flex">
      <DashboardMenu
        email={user.email}
        businesses={user.businesses.map(forMenu)}
        current={forMenu(business)}
      />
      <main className="min-w-0 flex-1 p-gutter-md lg:p-page-margin">{children}</main>
    </div>
  );
}
