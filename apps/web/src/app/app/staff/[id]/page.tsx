import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireBusiness } from '@/lib/auth/session';
import { loadStaff } from '../_lib/load-staff';
import { StaffHeader } from './_components/staff-header';

export const metadata: Metadata = { title: 'Staff member' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function StaffMemberPage({ params }: PageProps<'/app/staff/[id]'>) {
  const { business } = await requireBusiness('owner', 'admin');
  const { id } = await params;
  const { active, choices } = await loadStaff(business.id);
  // Also for archived people, and after switching to another business.
  const person = active.find((item) => item.id === id);
  if (!person) notFound();
  return <StaffHeader person={person} choices={choices} />;
}
