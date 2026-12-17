import { $ } from 'bun';
import { createInterface } from 'node:readline/promises';
import { resolve } from 'node:path';
import { constants, copyFileSync, renameSync } from 'node:fs';

const branch = (await $`git branch --show-current`.text()).trim();
if (process.argv.length !== 2 || !['main', 'next'].includes(branch)) {
  throw new Error('Run vp run changelog on main (stable) or next (RC).');
}
if (await $`git status --porcelain`.text())
  throw new Error('There are uncommitted changes.');
process.env.GITHUB_REF_NAME = branch;
const plan = await $`node_modules/.bin/bumpy status --json`.text();
const result =
  await $`bun ${resolve(import.meta.dirname, '../tools/release-plan.ts')} ${branch} < ${Buffer.from(plan)}`.quiet();
process.stderr.write(result.stderr);
const version = result.text().trim();
const tag = 'v' + version;
const existing =
  await $`git show-ref --verify --quiet refs/tags/${tag}`.nothrow();
if (existing.exitCode !== 1) throw new Error('Cannot create tag ' + tag);

await $`vp outdated --recursive`.nothrow();
async function confirmStep(message: string): Promise<void> {
  if (!process.stdin.isTTY)
    throw new Error('Release requires an interactive terminal.');
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const answer = await terminal.question(
      message + ' Press Enter to continue or Ctrl+C to abort. ',
    );
    if (answer !== '') throw new Error('Release cancelled.');
  } finally {
    terminal.close();
  }
}
await confirmStep(`After the manual smoke test, prepare ${tag} on ${branch}?`);
if (branch === 'next') {
  await $`node_modules/.bin/bumpy version --channel rc`;
} else {
  const local = 'apps/cli/CHANGELOG.md';
  copyFileSync('CHANGELOG.md', local, constants.COPYFILE_EXCL);
  await $`node_modules/.bin/bumpy version`;
  const manifest = (await Bun.file('apps/cli/package.json').json()) as {
    version: string;
  };
  if (manifest.version !== version)
    throw new Error('Unexpected release version.');
  renameSync(local, 'CHANGELOG.md');
  await $`vp install --frozen-lockfile --ignore-scripts`;
}
await $`git add -A -- .bumpy CHANGELOG.md apps/cli/package.json bun.lock`;
await $`git --no-pager diff --cached --find-renames`;
await confirmStep(`Commit and tag ${tag}?`);
await $`git commit -m ${'Prepare Web2Desk ' + tag}`;
await $`git tag -a ${tag} -m ${tag}`;
console.log(`Verify the commit and tag, then push: git push origin ${branch} refs/tags/${tag}
Create a GitHub Release from ${tag}. Mark RCs as pre-releases.`);
