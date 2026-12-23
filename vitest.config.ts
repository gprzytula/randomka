import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts on purpose: no PWA or preact plugins in the test run.
export default defineConfig({
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
