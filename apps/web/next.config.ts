import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

export default {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  transpilePackages: ['@ask-twice/core', '@ask-twice/db'],
  serverExternalPackages: ['pg', 'pg-boss'],
  poweredByHeader: false,
} satisfies NextConfig;
