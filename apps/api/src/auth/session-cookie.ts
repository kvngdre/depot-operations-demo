import type { CookieOptions } from 'express';
import type { IncomingMessage } from 'node:http';
import { SESSION_MS } from './sessions.service';

export const SESSION_COOKIE = 'depot_session';

/**
 * `httpOnly` hides the token from page scripts. `sameSite: 'lax'` stops other sites sending it with
 * a POST, PATCH or DELETE, which is the defence against cross-site request forgery.
 */
export const sessionCookieOptions = (secure: boolean): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure,
  path: '/',
  maxAge: SESSION_MS,
});

export function readSessionToken(request: IncomingMessage): string | undefined {
  const prefix = `${SESSION_COOKIE}=`;
  return request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
}
