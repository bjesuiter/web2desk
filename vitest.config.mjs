import { resolve } from 'node:path';

import { normalizePath } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [
      {
        // TypeScript resolves the shared build with rootDirs. Track the source in Vitest.
        find: /^(?:\.\.\/)+(?:cli\/)?shared\/lib\//,
        replacement: `${normalizePath(resolve(import.meta.dirname, 'apps/cli/shared/src'))}/`,
      },
    ],
  },
  test: {
    globals: true,
    setupFiles: ['apps/cli/src/testSetup.ts'],
    testTimeout: 15000,
    coverage: {
      enabled: true,
      include: [
        'apps/cli/src/**/*.ts',
        'apps/cli/shared/src/**/*.ts',
        'apps/electron/src/**/*.ts',
      ],
      exclude: ['**/*test.ts', '**/testSetup.ts', 'apps/electron/src/mocks/**'],
    },
    projects: [
      {
        extends: true,
        resolve: {
          alias: [
            {
              find: 'electron',
              replacement: normalizePath(
                resolve(
                  import.meta.dirname,
                  'apps/electron/src/mocks/electron.ts',
                ),
              ),
            },
          ],
        },
        test: {
          name: 'unit',
          include: ['apps/{cli,electron}/src/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['apps/cli/src/integration-test.ts'],
        },
      },
    ],
  },
});
