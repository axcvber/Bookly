'use client';

import { ErrorState, type ErrorPageProps } from '@/components/error-state';

export default function DashboardError({ error, retry }: ErrorPageProps) {
  return <ErrorState error={error} retry={retry} />;
}
