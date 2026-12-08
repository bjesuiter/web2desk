import { isBuiltin } from 'node:module';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

export default defineConfig({
  envDir: fileURLToPath(new URL('../..', import.meta.url)),
  resolve: {
    conditions: ['module', 'node', 'development|production'],
    mainFields: ['module', 'main'],
  },
  build: {
    // Keep the JavaScript target in sync with the Electron TypeScript build.
    target: 'es2018',
    outDir: 'lib',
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
