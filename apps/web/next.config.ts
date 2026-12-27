import { join } from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // A self-contained server build keeps the Docker image small.
  output: 'standalone',
  outputFileTracingRoot: join(import.meta.dirname, '../..'),
  poweredByHeader: false,
};

export default config;
