import { spawnSync } from 'node:child_process';
import {
  constants,
  copyFileSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const changelog = resolve(root, 'CHANGELOG.md');
const packageChangelog = resolve(root, 'apps/cli/CHANGELOG.md');
const cli = fileURLToPath(import.meta.resolve('@changesets/cli/bin.js'));
const args = process.argv.slice(2);
const isVersion = args[0] === 'version';

// Changesets writes beside the package manifest. Use a temporary copy so the
// repository root remains the only place where we track the changelog.
if (isVersion) {
  copyFileSync(changelog, packageChangelog, constants.COPYFILE_EXCL);
}

const result = spawnSync(process.execPath, [cli, ...args], {
  cwd: root,
  stdio: 'inherit',
});

if (isVersion) {
  if (result.status === 0) {
    renameSync(packageChangelog, changelog);
  } else if (readFileSync(packageChangelog).equals(readFileSync(changelog))) {
    rmSync(packageChangelog, { force: true });
  } else {
    console.error(
      `Changesets failed after writing ${packageChangelog}. Review that file before retrying.`,
    );
  }
}

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
