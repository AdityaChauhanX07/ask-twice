import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

export default {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  transpilePackages: ['@ask-twice/core', '@ask-twice/db'],
  serverExternalPackages: ['pg', 'pg-boss'],
  poweredByHeader: false,
  // The content security policy is in src/middleware.ts, because it changes with every request.
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        // Links to checks and invites carry a token.
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    },
  ],
  // Room for five screenshots, see app/send.
  experimental: { serverActions: { bodySizeLimit: '25mb' } },
} satisfies NextConfig;
