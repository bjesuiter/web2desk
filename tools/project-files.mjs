import { cpSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const cli = resolve(root, 'app/cli');
const electron = resolve(root, 'app/electron');
const buildOutputs = [
  'coverage',
  'app/cli/app',
  'app/cli/lib',
  'app/cli/shared/lib',
  'app/cli/LICENSE.md',
  'app/cli/README.md',
  'app/electron/lib',
  'app/electron/dist',
];
const action = process.argv[2];

switch (action) {
  case 'clean':
  case 'clean:full': {
    const paths =
      action === 'clean:full'
        ? [
            ...buildOutputs,
            'app/cli/node_modules',
            'app/electron/node_modules',
            'node_modules',
          ]
        : buildOutputs;

    for (const path of paths) {
      rmSync(resolve(root, path), {
        recursive: true,
        force: true,
        maxRetries: 3,
      });
    }
    break;
  }
  case 'stage-package-assets':
    cpSync(resolve(electron, 'src/static'), resolve(electron, 'lib/static'), {
      recursive: true,
      verbatimSymlinks: true,
    });
    for (const file of ['preload.js', 'preload.js.map']) {
      cpSync(resolve(electron, 'dist', file), resolve(electron, 'lib', file));
    }
    // Keep the installed CLI's Electron template layout.
    for (const asset of ['lib', 'inject', 'nativefier.json', 'package.json']) {
      cpSync(resolve(electron, asset), resolve(cli, 'app', asset), {
        recursive: true,
        verbatimSymlinks: true,
      });
    }
    for (const file of ['LICENSE.md', 'README.md']) {
      cpSync(resolve(root, file), resolve(cli, file));
    }
    break;
  default:
    throw new Error('Expected clean, clean:full, or stage-package-assets');
}
