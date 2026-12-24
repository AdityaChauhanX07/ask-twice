import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

export default {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  transpilePackages: ['@ask-twice/core', '@ask-twice/db'],
  serverExternalPackages: ['pg', 'pg-boss'],
  poweredByHeader: false,
  // Room for five screenshots, see app/send.
  experimental: { serverActions: { bodySizeLimit: '25mb' } },
} satisfies NextConfig;
