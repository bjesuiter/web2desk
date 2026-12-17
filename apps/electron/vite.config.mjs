import { isBuiltin } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, normalizePath } from 'vite-plus';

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
    outDir: '../../dist/intermediate/electron-bundle',
    emptyOutDir: true,
    minify: false,
    // Node cannot read an external map inside app.asar.
    sourcemap: 'inline',
    lib: {
      entry: { app: 'src/app.ts', preload: 'src/preload.ts' },
      formats: ['cjs'],
      fileName: (_format, name) => name + '.js',
    },
    rolldownOptions: {
      platform: 'node',
      output: { sourcemapExcludeSources: true },
      external: (id) => id === 'electron' || isBuiltin(id),
    },
  },
});
