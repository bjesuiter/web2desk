// Read Bumpy's plan before versioning. On next the manifest stays at the stable
// baseline, so the registry-derived version must travel in the Git tag.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [branch, tag] = process.argv.slice(2);
const { channel, releases, bumpFiles } = JSON.parse(
  readFileSync(0, 'utf8'),
) as {
  channel?: string;
  releases: { name: string; newVersion: string }[];
  bumpFiles: { shipped?: boolean; summary: string }[];
};
const [release] = releases;
if (releases.length !== 1 || release.name !== 'web2desk') {
  throw new Error('Expected exactly one Web2Desk release.');
}
const rc = branch === 'next';
const pattern = rc ? /^\d+\.\d+\.\d+-rc\.\d+$/ : /^\d+\.\d+\.\d+$/;
if (
  (rc ? channel !== 'rc' : branch !== 'main' || channel) ||
  !pattern.test(release.newVersion)
) {
  throw new Error('Unexpected Bumpy channel or unresolved version.');
}
const pending = bumpFiles.filter((file) => !file.shipped);
if (rc) {
  // Bumpy 1.19 can fall back to rc.0 when the registry lookup fails.
  // Only prepare a tag if npm confirms the target is still available.
  const published = JSON.parse(
    execFileSync('npm', ['view', 'web2desk', 'versions', '--json'], {
      encoding: 'utf8',
    }),
  ) as string[];
  const [target, candidate] = release.newVersion.split('-rc.');
  const prefix = target + '-rc.';
  const stale = published.some(
    (version) =>
      version.startsWith(prefix) &&
      Number(version.slice(prefix.length)) >= Number(candidate),
  );
  if (published.includes(target) || stale) {
    throw new Error(
      'Version already published or outdated. Sync next with main and recheck npm.',
    );
  }
}
if (tag) {
  if (!rc || pending.length || tag !== 'v' + release.newVersion) {
    throw new Error('RC tag does not match the prepared channel release.');
  }
} else {
  if (!pending.length) throw new Error('No new bump files to release.');
  for (const file of pending) console.error(file.summary + '\n');
}
console.log(release.newVersion);
