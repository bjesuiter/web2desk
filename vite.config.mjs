const compile = 'tsc --build apps/cli/shared apps/cli/src apps/electron';
const link = 'node tools/project-files.mts link-build-dependencies';

export default {
  run: {
    tasks: {
      compile: {
        command: [link, compile],
        cache: false,
      },
      'build:clean': {
        command: 'node tools/project-files.mts clean:build',
        cache: false,
      },
      'build:compile': {
        command: [link, compile],
        dependsOn: ['build:clean'],
        cache: false,
      },
      'build-app': {
        command: 'vite build apps/electron',
        dependsOn: ['build:compile'],
        cache: {
          input: [
            { auto: true },
            '.node-version',
            'package.json',
            'bun.lock',
            'bunfig.toml',
            'dist/cli/shared/lib/**',
          ],
          env: ['NODE_ENV', 'VITE_*'],
          output: ['dist/intermediate/electron-bundle/**'],
        },
      },
      'build:icns': {
        command: 'node packages/icns-wasm/build.mjs',
        cache: false,
      },
      build: {
        command: 'node tools/project-files.mts stage-package-assets',
        dependsOn: ['build-app', 'build:icns'],
        cache: false,
      },
      test: {
        command: 'vitest run',
        dependsOn: ['build'],
        cache: false,
      },
      'test:unit': {
        command: 'vitest run --project unit --no-cache --no-fsModuleCache',
        cache: {
          input: [
            { auto: true },
            '.node-version',
            'package.json',
            'bun.lock',
            'bunfig.toml',
            '!coverage/**',
          ],
          env: ['CI', 'LOGLEVEL'],
          output: ['coverage/**'],
        },
      },
      'test:integration': {
        command: 'vitest run --project integration',
        dependsOn: ['build'],
        cache: false,
      },
      'test:playwright': {
        command: 'vitest run --config vitest.playwright.config.mjs',
        dependsOn: ['build'],
        cache: false,
      },
      'test:manual': {
        command: 'bash .github/manual-test',
        dependsOn: ['build'],
        cache: false,
      },
      'watch:tests-after-build': {
        command: 'vitest --watch --coverage.enabled=false',
        dependsOn: ['build'],
        cache: false,
      },
      'watch:compile-after-build': {
        command: `${compile} --watch`,
        dependsOn: ['build'],
        cache: false,
      },
      watch: {
        // Vite Task starts both watchers once their shared build completes.
        command: 'node -e ""',
        dependsOn: ['watch:compile-after-build', 'watch:tests-after-build'],
        cache: false,
      },
    },
  },
};
