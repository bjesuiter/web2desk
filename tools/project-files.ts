import {
  cpSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
  type CopySyncOptions,
} from 'node:fs';
import { relative, resolve } from 'node:path';
import { buildIcnsWasm, icnsWasmOutput } from '../packages/icns-wasm/build.ts';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const cli = resolve(root, 'apps/cli');
const electron = resolve(root, 'apps/electron');
const icns = resolve(root, 'packages/icns-wasm');
const cliOutput = resolve(dist, 'cli');
const electronOutput = resolve(dist, 'electron');
const electronIntermediate = resolve(dist, 'intermediate/electron');
const electronBundle = resolve(dist, 'intermediate/electron-bundle');
const copyOptions: CopySyncOptions = {
  recursive: true,
  verbatimSymlinks: true,
};
const buildOutputs: readonly string[] = [
  'coverage',
  // Clean up output from older checkouts when switching branches.
  'app/cli/app',
  'app/cli/lib',
  'app/cli/shared/lib',
  'app/cli/LICENSE.md',
  'app/cli/README.md',
  'app/electron/lib',
  'app/electron/dist',
];
const action: string | undefined = process.argv[2];

switch (action) {
  case 'clean:build':
  case 'clean':
  case 'clean:full': {
    const paths = [...buildOutputs];
    if (action === 'clean:build') {
      const distEntry = lstatSync(dist, { throwIfNoEntry: false });
      if (distEntry?.isDirectory()) {
        paths.push(
          ...readdirSync(dist)
            .map((entry) => resolve(dist, entry))
            .filter((entry) => entry !== icnsWasmOutput),
        );
      } else if (distEntry) {
        paths.push(dist);
      }
    } else {
      paths.push(dist);
    }
    if (action === 'clean:full') {
      paths.push(
        resolve(cli, 'node_modules'),
        resolve(electron, 'node_modules'),
        'app/cli/node_modules',
        'app/electron/node_modules',
        'node_modules',
      );
    }

    for (const path of paths) {
      rmSync(resolve(root, path), {
        recursive: true,
        force: true,
        maxRetries: 3,
      });
    }
    break;
  }
  case 'link-build-dependencies': {
    // Emitted CLI declarations and local JS resolve from dist. Each output
    // needs its own workspace's dependencies. npm pack excludes node_modules.
    const links: readonly [workspace: string, output: string][] = [
      [cli, cliOutput],
      [electron, electronIntermediate],
    ];
    for (const [workspace, output] of links) {
      const dependencies = resolve(workspace, 'node_modules');
      if (!statSync(dependencies, { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error(
          `Missing ${dependencies}. Run vp install --frozen-lockfile to install dependencies.`,
        );
      }

      const link = resolve(output, 'node_modules');
      mkdirSync(output, { recursive: true });
      if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) {
        if (resolve(output, readlinkSync(link)) === dependencies) continue;
        unlinkSync(link);
      }

      // Windows junctions use absolute targets and need no symlink privileges.
      const target =
        process.platform === 'win32'
          ? dependencies
          : relative(output, dependencies);
      symlinkSync(target, link, 'junction');
    }
    break;
  }
  case 'stage-package-assets': {
    cpSync(electronBundle, resolve(electronOutput, 'lib'), copyOptions);
    const icnsOutput = resolve(cliOutput, 'lib/icns-wasm');
    cpSync(buildIcnsWasm(), icnsOutput, copyOptions);
    cpSync(
      resolve(icns, 'THIRD-PARTY-NOTICES.txt'),
      resolve(icnsOutput, 'THIRD-PARTY-NOTICES.txt'),
    );
    cpSync(
      resolve(electron, 'src/static'),
      resolve(electronOutput, 'lib/static'),
      copyOptions,
    );
    // Vite emits app.js and preload.js as CommonJS. Keep the bootstrap separate.
    cpSync(
      resolve(electronIntermediate, 'main.js'),
      resolve(electronOutput, 'lib', 'main.js'),
    );
    for (const asset of ['inject', 'web2desk.json', 'package.json']) {
      cpSync(
        resolve(electron, asset),
        resolve(electronOutput, asset),
        copyOptions,
      );
    }
    cpSync(electronOutput, resolve(cliOutput, 'app'), copyOptions);
    for (const asset of ['.npmignore', 'package.json']) {
      cpSync(resolve(cli, asset), resolve(cliOutput, asset), copyOptions);
    }
    // Bumpy keeps the stable version in Git throughout an RC cycle.
    const tag = process.env.WEB2DESK_RELEASE_TAG;
    if (tag) {
      const manifest = resolve(cliOutput, 'package.json');
      const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as {
        version: string;
      };
      if (/^v\d+\.\d+\.\d+-rc\.\d+$/.test(tag)) {
        pkg.version = tag.slice(1);
        writeFileSync(manifest, JSON.stringify(pkg, null, 2) + '\n');
      } else if (tag !== 'v' + pkg.version || pkg.version === '0.0.0') {
        throw new Error(`Invalid Web2Desk release tag: ${tag}`);
      }
    }
    for (const file of ['LICENSE.md', 'README.md']) {
      cpSync(resolve(root, file), resolve(cliOutput, file));
    }
    break;
  }
  default:
    throw new Error(
      'Expected clean, clean:build, clean:full, link-build-dependencies, or stage-package-assets',
    );
}
