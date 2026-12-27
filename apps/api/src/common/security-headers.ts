import type { NextFunction, Request, Response } from 'express';

/**
 * Strict-Transport-Security is left to the HTTPS proxy, which is the only part of a deployment that
 * knows HTTPS is in use.
 */
export function securityHeaders(request: Request, response: Response, next: NextFunction): void {
  // The API returns data, never pages, so nothing may load or run. The docs page is the exception.
  const isDocs = /^\/docs(\/|$)/.test(request.path);
  response.set({
    'Content-Security-Policy': isDocs
      ? "frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
      : "default-src 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    // Responses hold personal and business data, so no browser or proxy should keep a copy.
    'Cache-Control': 'no-store',
  });
  next();
}
