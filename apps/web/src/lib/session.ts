import { cache } from 'react';
import { meResponseSchema, type BusinessResponse, type MeResponse } from '@bookly/shared';
import { io } from 'next/cache';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { z } from 'zod';
import { validateEnv } from '@/env';
import { callApi } from '@/lib/api';
import { BUSINESS_COOKIE, pickBusiness } from '@/lib/business-cookie';
import { createClient } from '@/lib/supabase/server';

type Role = BusinessResponse['role'];

/** The login token, or null when nobody is signed in. */
const getToken = cache(async (): Promise<string | null> => {
  // Checking the login needs the current time, so it cannot happen in advance.
  await io();
  const supabase = await createClient();
  // Checks the signature. getSession alone would trust the cookie.
  const { data } = await supabase.auth.getClaims();
  if (!data) return null;
  const { data: current } = await supabase.auth.getSession();
  return current.session?.access_token ?? null;
});

export async function isSignedIn(): Promise<boolean> {
  return (await getToken()) !== null;
}

/** Calls our API as the signed-in user. */
export async function api<Schema extends z.ZodType>(
  path: `/${string}`,
  request: { response: Schema; method?: 'POST' | 'PATCH' | 'DELETE'; body?: unknown },
): Promise<z.output<Schema>> {
  const token = await getToken();
  if (!token) redirect('/login');
  const { API_URL } = validateEnv(process.env);
  return callApi({ ...request, url: new URL(path, API_URL).toString(), token });
}

export const requireUser = cache((): Promise<MeResponse> =>
  api('/me', { response: meResponseSchema }),
);

/**
 * The business the user is working in. Every page and action of the dashboard
 * calls this itself, because a layout does not run again on each navigation.
 * The API checks the role again; this only decides what to show.
 */
export async function requireBusiness(
  ...roles: Role[]
): Promise<{ user: MeResponse; business: BusinessResponse }> {
  const user = await requireUser();
  const store = await cookies();
  const business = pickBusiness(user.businesses, store.get(BUSINESS_COOKIE)?.value);
  if (!business) redirect('/onboarding');
  if (roles.length > 0 && !roles.includes(business.role)) notFound();
  return { user, business };
}

export async function rememberBusiness(id: string): Promise<void> {
  const { WEB_URL } = validateEnv(process.env);
  const store = await cookies();
  store.set(BUSINESS_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: WEB_URL.startsWith('https:'),
    maxAge: 60 * 60 * 24 * 365,
    path: '/',
  });
}
