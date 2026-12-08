import { isBuiltin } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, normalizePath } from 'vite';

export default defineConfig({
  envDir: fileURLToPath(new URL('../..', import.meta.url)),
  resolve: {
    alias: [
      {
        // TypeScript resolves the shared build with rootDirs. Vite needs its path.
        find: /^(?:\.\.\/)+cli\/shared\/lib\//,
        replacement: `${normalizePath(resolve(import.meta.dirname, '../../dist/cli/shared/lib'))}/`,
      },
    ],
    conditions: ['module', 'node', 'development|production'],
    mainFields: ['module', 'main'],
  },
  build: {
    // Keep the JavaScript target in sync with the Electron TypeScript build.
    target: 'es2018',
    outDir: '../../dist/electron/lib',
    // The staging script also puts preload and static files here.
    emptyOutDir: false,
    minify: false,
    sourcemap: true,
    lib: {
      entry: 'src/main.ts',
      formats: ['cjs'],
      fileName: () => 'main.js',
    },
    rolldownOptions: {
      platform: 'node',
      external: (id) => id === 'electron' || isBuiltin(id),
    },
  },
});
