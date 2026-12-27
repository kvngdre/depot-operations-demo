'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { callApi, SESSION_COOKIE } from '@/lib/api';
import { parseSessionCookie } from '@/lib/session-cookie';

export interface LoginState {
  error?: string;
  email?: string;
}

export async function demoSignIn(_: LoginState, form: FormData): Promise<LoginState> {
  return signIn('/auth/demo-login', { role: form.get('role') });
}

export async function passwordSignIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '');
  const state = await signIn('/auth/login', { email, password: form.get('password') });
  // Returned so the form keeps the email after a failed attempt.
  return { ...state, email };
}

export async function signOut(): Promise<void> {
  // Clear the browser's cookie even if the API is down.
  await callApi('/auth/logout', { method: 'POST' }).catch(() => undefined);
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/login');
}

async function signIn(path: string, body: unknown): Promise<LoginState> {
  const response = await callApi(path, { method: 'POST', body }).catch(() => undefined);
  if (!response?.ok) return { error: explain(response?.status) };

  const session = parseSessionCookie(response.headers.getSetCookie(), SESSION_COOKIE);
  if (!session) return { error: explain(undefined) };
  (await cookies()).set(SESSION_COOKIE, session.value, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: session.secure,
    maxAge: session.maxAge,
  });
  redirect('/');
}

function explain(status: number | undefined): string {
  switch (status) {
    case 400:
      return 'Enter a valid email address and password.';
    case 401:
      return 'Email or password is incorrect.';
    case 404:
      return 'Demo sign-in is not available.';
    case 429:
      return 'Too many failed attempts for this email. Try again in 15 minutes.';
    default:
      return 'The system is not responding. Try again in a moment.';
  }
}
