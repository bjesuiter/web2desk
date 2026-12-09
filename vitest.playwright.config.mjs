import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    // Preserve the staged app and inject paths used by Playwright's Electron launch.
    include: ['dist/cli/lib/playwright-test.js'],
    setupFiles: ['apps/cli/src/testSetup.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
