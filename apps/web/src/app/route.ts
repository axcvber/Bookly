import { redirect } from 'next/navigation';
import { START_PAGE } from '@/lib/redirect';
import { isSignedIn } from '@/lib/session';

/** Until there is a landing page. A route, so that the browser gets a real redirect. */
export async function GET(): Promise<never> {
  redirect((await isSignedIn()) ? START_PAGE : '/login');
}
