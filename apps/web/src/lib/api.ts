import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { CurrentUserData } from './api-types';

export const SESSION_COOKIE = 'depot_session';

/** Read at run time. The browser never talks to this address. */
const baseUrl = () => process.env.API_INTERNAL_URL ?? 'http://localhost:3001';

/** Calls the API as the signed-in user, by passing on their session cookie. */
export async function callApi(path: string, init: { method?: string; body?: unknown } = {}) {
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  // Lets the API limit sign-ins per visitor. Otherwise they would all appear to come from here.
  const visitor = (await headers()).get('x-forwarded-for');
  return fetch(`${baseUrl()}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body !== undefined && { 'Content-Type': 'application/json' }),
      ...(visitor && { 'X-Forwarded-For': visitor }),
      ...(session && { Cookie: `${SESSION_COOKIE}=${session}` }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
}

/** For pages. Sends the visitor to sign in if their session has ended. */
export async function getJson<T>(path: string): Promise<T> {
  const response = await callApi(path);
  if (response.status === 401) redirect('/login');
  if (!response.ok) throw new Error(`GET ${path} failed with status ${response.status}`);
  return (await response.json()) as T;
}

/** Cached for one request, so a layout and its page can both ask without a second call. */
export const requireUser = cache(() => getJson<CurrentUserData>('/auth/me'));
