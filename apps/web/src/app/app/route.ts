import { redirect } from 'next/navigation';
import { START_PAGE } from '@/lib/redirect';

export function GET(): never {
  redirect(START_PAGE);
}
