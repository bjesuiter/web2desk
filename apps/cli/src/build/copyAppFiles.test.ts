import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { copyAppFiles } from './copyAppFiles';

describe('copyAppFiles', () => {
  let root: string;
  let source: string;
  let destination: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'web2desk-copy-'));
    source = join(root, 'staging');
    destination = join(root, 'installed');
    await fs.mkdir(source);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  test('merges upgrades without removing unrelated files or empty directories', async () => {
    await fs.mkdir(join(source, 'empty'));
    const executable = join(source, 'app');
    const installed = join(destination, 'app');
    await fs.writeFile(executable, 'new');
    await fs.chmod(executable, 0o755);
    const timestamp = new Date('2020-01-01T00:00:00Z');
    await fs.utimes(executable, timestamp, timestamp);
    await fs.mkdir(destination);
    await fs.writeFile(installed, 'old');
    await fs.writeFile(join(destination, 'custom'), 'keep');

    await copyAppFiles(source, destination, { force: false });
    expect(await fs.readFile(installed, 'utf8')).toBe('old');

    await copyAppFiles(source, destination, {
      force: true,
      preserveTimestamps: true,
    });
    const stats = await fs.stat(installed);
    expect(stats.mtime).toEqual(timestamp);
    if (process.platform !== 'win32') expect(stats.mode & 0o777).toBe(0o755);
    expect(await fs.readFile(installed, 'utf8')).toBe('new');
    expect(await fs.readFile(join(destination, 'custom'), 'utf8')).toBe('keep');
    expect(await fs.readdir(join(destination, 'empty'))).toEqual([]);
  });

  test.skipIf(process.platform === 'win32')(
    'keeps framework links relative after staging is removed',
    async () => {
      await fs.mkdir(join(source, 'Versions/A'), { recursive: true });
      await fs.writeFile(join(source, 'Versions/A/Squirrel'), 'binary');
      await fs.symlink('A', join(source, 'Versions/Current'));
      await fs.symlink('Versions/Current/Squirrel', join(source, 'Squirrel'));

      await copyAppFiles(source, destination, { preserveTimestamps: true });
      await fs.rm(source, { recursive: true });
      expect(await fs.readlink(join(destination, 'Versions/Current'))).toBe(
        'A',
      );
      const binary = join(destination, 'Squirrel');
      expect(await fs.readlink(binary)).toBe('Versions/Current/Squirrel');
      expect(await fs.readFile(binary, 'utf8')).toBe('binary');
    },
  );
});
