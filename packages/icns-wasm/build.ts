import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = import.meta.dirname;
export const icnsWasmOutput = resolve(root, '../../dist/icns-wasm');
const target = 'wasm32-unknown-unknown';
const bindgenVersion = '0.2.114';
const runtimeFiles = ['index.cjs', 'icns.js', 'icns_bg.wasm'];

export function buildIcnsWasm(): string {
  const sources = readdirSync(join(root, 'src'), {
    recursive: true,
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  const inputs = [
    ...[
      'Cargo.toml',
      'Cargo.lock',
      'rust-toolchain.toml',
      'build.ts',
      'index.cjs',
    ].map((file) => join(root, file)),
    ...sources,
  ];
  const hash = createHash('sha256');
  for (const input of inputs) {
    hash.update(input.slice(root.length + 1).replaceAll('\\', '/'));
    hash.update('\0');
    hash.update(createHash('sha256').update(readFileSync(input)).digest());
  }

  const cache = icnsWasmOutput;
  const output = join(cache, hash.digest('hex'));
  const complete = (): boolean =>
    runtimeFiles.every((file) => existsSync(join(output, file)));
  if (complete()) {
    console.error('Reusing the local ICNS WASM build');
    return output;
  }

  if (!hasPinnedBindgen()) {
    throw new Error(
      'Run vp run setup:icns-wasm to install the pinned WASM build tools.',
    );
  }

  console.error('Building the ICNS WASM decoder');
  mkdirSync(cache, { recursive: true });
  if (existsSync(output) && !complete()) rmSync(output, { recursive: true });
  const staging = mkdtempSync(join(cache, 'build-'));
  try {
    run('cargo', [
      'rustc',
      '--locked',
      '--release',
      '--target',
      target,
      '--target-dir',
      'target',
      '--',
      '-C',
      'link-arg=--max-memory=134217728',
    ]);
    run('wasm-bindgen', [
      '--target',
      'nodejs',
      '--no-typescript',
      '--out-dir',
      staging,
      '--out-name',
      'icns',
      join('target', target, 'release', 'web2desk_icns_wasm.wasm'),
    ]);
    copyFileSync(join(root, 'index.cjs'), join(staging, 'index.cjs'));
    if (!complete()) {
      // Preserve the completed output if another process published it first.
      try {
        renameSync(staging, output);
      } catch (error) {
        if (!complete()) throw error;
      }
    }
    return output;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: ['inherit', process.stderr, 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} exited with ${result.status ?? result.signal}`);
  }
}

function hasPinnedBindgen(): boolean {
  const result = spawnSync('wasm-bindgen', ['--version'], {
    cwd: root,
    encoding: 'utf8',
  });
  return (
    result.status === 0 &&
    result.stdout.trim() === `wasm-bindgen ${bindgenVersion}`
  );
}

if (import.meta.main) {
  if (process.argv[2] === '--install-toolchain') {
    // Running within the workspace selects rust-toolchain.toml, including its target.
    run('rustc', ['--version']);
    if (!hasPinnedBindgen()) {
      run('cargo', [
        'install',
        'wasm-bindgen-cli',
        '--version',
        bindgenVersion,
        '--locked',
      ]);
    }
  } else {
    console.log(relative(process.cwd(), buildIcnsWasm()));
  }
}
