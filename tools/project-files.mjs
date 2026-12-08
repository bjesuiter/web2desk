import { cpSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const cli = resolve(root, 'apps/cli');
const electron = resolve(root, 'apps/electron');
const cliOutput = resolve(dist, 'cli');
const electronOutput = resolve(dist, 'electron');
const copyOptions = { recursive: true, verbatimSymlinks: true };
const buildOutputs = [
  'coverage',
  'dist',
  // Clean up output from older checkouts when switching branches.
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
            resolve(cli, 'node_modules'),
            resolve(electron, 'node_modules'),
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
    cpSync(
      resolve(electron, 'src/static'),
      resolve(electronOutput, 'lib/static'),
      copyOptions,
    );
    for (const file of ['preload.js', 'preload.js.map']) {
      cpSync(
        resolve(dist, 'intermediate/electron', file),
        resolve(electronOutput, 'lib', file),
      );
    }
    for (const asset of ['inject', 'nativefier.json', 'package.json']) {
      cpSync(
        resolve(electron, asset),
        resolve(electronOutput, asset),
        copyOptions,
      );
    }
    cpSync(electronOutput, resolve(cliOutput, 'app'), copyOptions);
    for (const asset of ['.npmignore', 'icon-scripts', 'package.json']) {
      cpSync(resolve(cli, asset), resolve(cliOutput, asset), copyOptions);
    }
    for (const file of ['LICENSE.md', 'README.md']) {
      cpSync(resolve(root, file), resolve(cliOutput, file));
    }
    break;
  default:
    throw new Error('Expected clean, clean:full, or stage-package-assets');
}
