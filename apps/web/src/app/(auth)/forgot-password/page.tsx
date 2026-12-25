import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/app/(auth)/_components/forms';

export const metadata: Metadata = { title: 'Forgot your password?' };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
