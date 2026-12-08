import { cpSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const buildDirectories = [
  'coverage',
  'lib',
  'app/lib',
  'app/dist',
  'shared/lib',
];
const action = process.argv[2];

switch (action) {
  case 'clean':
  case 'clean:full': {
    const directories =
      action === 'clean:full'
        ? [...buildDirectories, 'app/node_modules', 'node_modules']
        : buildDirectories;

    for (const directory of directories) {
      rmSync(resolve(root, directory), {
        recursive: true,
        force: true,
        maxRetries: 3,
      });
    }
    break;
  }
  case 'copy-app-static':
    cpSync(resolve(root, 'app/src/static'), resolve(root, 'app/lib/static'), {
      recursive: true,
      verbatimSymlinks: true,
    });
    for (const file of ['preload.js', 'preload.js.map']) {
      cpSync(resolve(root, 'app/dist', file), resolve(root, 'app/lib', file));
    }
    break;
  default:
    throw new Error('Expected clean, clean:full, or copy-app-static');
}
