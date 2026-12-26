import { manageResponseSchema } from '@bookly/shared';
import type { Metadata } from 'next';
import { io } from 'next/cache';
import { notFound } from 'next/navigation';
import { AccentStyle } from '@/components/accent-style';
import { ApiError } from '@/lib/api/client';
import { manageApi } from '@/lib/api/public-api';
import { Manage } from './_components/manage';

export const metadata: Metadata = {
  title: 'Your appointment',
  // The address contains a secret.
  referrer: 'same-origin',
  robots: 'noindex',
};

// The page arrives complete, without a placeholder.
export const instant = false;

async function loadAppointment(token: string) {
  // What is still possible depends on the current time.
  await io();
  try {
    return await manageApi(token, '', { response: manageResponseSchema });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'APPOINTMENT_NOT_FOUND') notFound();
    throw error;
  }
}

export default async function ManagePage({ params }: PageProps<'/manage/[token]'>) {
  const { token } = await params;
  const appointment = await loadAppointment(token);
  const { accentColor } = appointment.business;
  return (
    <>
      {accentColor && <AccentStyle color={accentColor} />}
      <Manage {...{ token, appointment }} />
    </>
  );
}
