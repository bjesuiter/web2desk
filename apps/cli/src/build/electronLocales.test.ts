import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { electronLocaleHook } from './electronLocales';

let buildPath: string;
beforeEach(async () => {
  buildPath = await mkdtemp(join(tmpdir(), 'web2desk-locales-'));
});
afterEach(async () => {
  await rm(buildPath, { recursive: true, force: true });
});

test('keeps German variants and English fallback in the macOS framework', async () => {
  const contents = join(buildPath, 'Electron.app/Contents');
  const framework = join(
    contents,
    'Frameworks/Electron Framework.framework/Versions/A/Resources',
  );
  const markers = join(contents, 'Resources');
  for (const dir of [markers, framework]) {
    for (const name of ['en', 'de', 'fr', 'de_NEUTER', 'fr_MASCULINE']) {
      await mkdir(join(dir, name + '.lproj'), { recursive: true });
    }
  }
  await writeFile(join(framework, 'resources.pak'), '');
  await electronLocaleHook('de-DE')({ buildPath, platform: 'darwin' });
  expect((await readdir(framework)).sort()).toEqual([
    'de.lproj',
    'de_NEUTER.lproj',
    'en.lproj',
    'resources.pak',
  ]);
  expect((await readdir(markers)).sort()).toEqual([
    'de.lproj',
    'de_NEUTER.lproj',
    'en.lproj',
  ]);
});

test.each(['linux', 'win32'])(
  'validates languages before removing %s packs',
  async (platform) => {
    const directory = join(buildPath, 'locales');
    await mkdir(directory);
    const names = ['de.pak', 'en-US.pak', 'fr.pak', 'it.pak', 'other.txt'];
    for (const name of names) await writeFile(join(directory, name), '');
    expect(() => electronLocaleHook('../de')).toThrow();
    await expect(
      electronLocaleHook('de,zz')({ buildPath, platform }),
    ).rejects.toThrow('zz');
    expect((await readdir(directory)).sort()).toEqual(names);
    await electronLocaleHook('de-DE, fr')({ buildPath, platform });
    expect((await readdir(directory)).sort()).toEqual([
      'de.pak',
      'en-US.pak',
      'fr.pak',
      'other.txt',
    ]);
  },
);
