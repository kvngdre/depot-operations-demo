import { join } from 'node:path';
import type { NextConfig } from 'next';

/**
 * No script rules yet: Next.js adds inline scripts, so those need a nonce on every request.
 * Strict-Transport-Security is left to the HTTPS proxy.
 */
const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
];

const config: NextConfig = {
  headers: () => Promise.resolve([{ source: '/:path*', headers: securityHeaders }]),
  // Passes live connections on to the API, which has no public address. Fixed when the app is built.
  rewrites: () =>
    Promise.resolve([
      {
        source: '/live',
        destination: `${process.env.API_INTERNAL_URL ?? 'http://localhost:3001'}/live`,
      },
    ]),
  // A self-contained server build keeps the Docker image small.
  output: 'standalone',
  outputFileTracingRoot: join(import.meta.dirname, '../..'),
  poweredByHeader: false,
};

export default config;
