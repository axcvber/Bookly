import { redirect } from 'next/navigation';
import { START_PAGE } from '@/lib/auth/redirect';

export function GET(): never {
  redirect(START_PAGE);
}
