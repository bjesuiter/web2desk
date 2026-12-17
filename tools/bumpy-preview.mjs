import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  assembleReleasePlan,
  DependencyGraph,
  discoverPackages,
  generateChangelogEntry,
  loadConfig,
  parseBumpFile,
} from '@varlock/bumpy';

const root = resolve(import.meta.dirname, '..');
const config = await loadConfig(root);
const packages = await discoverPackages(root, config);
const changesets = resolve(root, '.changeset');
const pending = [];

// Read only pending changes. Changesets keeps previously shipped RC notes in pre/.
for (const name of (await readdir(changesets)).sort()) {
  if (!name.endsWith('.md') || name === 'README.md') continue;
  const content = await readFile(resolve(changesets, name), 'utf8');
  const { bumpFile, errors } = parseBumpFile(content, name.slice(0, -3));
  if (errors.length) throw new Error(errors.join('\n'));
  if (bumpFile) pending.push(bumpFile);
}

const plan = assembleReleasePlan(
  pending,
  packages,
  new DependencyGraph(packages),
  config,
);
for (const warning of plan.warnings) console.warn(warning);
console.log(
  'Bumpy stable preview only. Changesets determines the actual release, including RCs.',
);
if (!plan.releases.length) console.log('No pending releases.');
for (const release of plan.releases) {
  console.log(release.name, release.type);
  console.log(await generateChangelogEntry(release, plan.bumpFiles));
}
