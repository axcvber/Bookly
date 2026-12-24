'use client';

import { ErrorState } from '@/components/error-state';

export default function DashboardError({ retry }: { retry: () => void }) {
  return <ErrorState retry={retry} />;
}
