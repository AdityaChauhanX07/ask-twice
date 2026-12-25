import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)) },
  },
  // The *.spec.ts files in e2e are for Playwright.
  test: { include: ['**/*.test.ts'] },
});
