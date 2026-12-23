import type { NextConfig } from 'next';

export default {
  transpilePackages: ['@ask-twice/core', '@ask-twice/db'],
  serverExternalPackages: ['pg', 'pg-boss'],
  poweredByHeader: false,
} satisfies NextConfig;
