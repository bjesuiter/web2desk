import { readdir, rm, rmdir } from 'node:fs/promises';
import { join } from 'node:path';

export function electronLocaleHook(input: string) {
  const keep = new Set(['en']);
  for (const tag of input.split(',')) {
    const locale = new Intl.Locale(tag.trim());
    keep.add(locale.language);
  }

  return async ({
    buildPath,
    platform,
  }: {
    buildPath: string;
    platform: string;
  }): Promise<void> => {
    const mac = platform === 'darwin' || platform === 'mas';
    const resources = join(buildPath, 'Electron.app/Contents');
    const directory = mac
      ? join(
          resources,
          'Frameworks/Electron Framework.framework/Versions/A/Resources',
        )
      : join(buildPath, 'locales');
    const entries = await readdir(directory, { withFileTypes: true });
    const packs = entries.flatMap((entry) => {
      const match = mac
        ? entry.isDirectory() &&
          /^([a-z]{2,3})(?:_[A-Z0-9]+)*\.lproj$/.exec(entry.name)
        : entry.isFile() &&
          /^([a-z]{2,3})(?:-[A-Za-z0-9]+)*\.pak$/.exec(entry.name);
      return match ? [{ name: entry.name, language: match[1] }] : [];
    });
    for (const language of keep) {
      if (!packs.some((pack) => pack.language === language)) {
        throw new Error(
          `Electron has no locale pack for "${language}" on ${platform}`,
        );
      }
    }
    // Cocoa uses empty app-level .lproj directories to discover supported languages.
    if (mac) {
      const markers = join(resources, 'Resources');
      for (const entry of await readdir(markers, { withFileTypes: true })) {
        if (
          !entry.isDirectory() ||
          !packs.some(
            (pack) => pack.name === entry.name && !keep.has(pack.language),
          )
        )
          continue;
        const marker = join(markers, entry.name);
        if ((await readdir(marker)).length === 0) await rmdir(marker);
      }
    }
    for (const pack of packs) {
      if (!keep.has(pack.language)) {
        await rm(join(directory, pack.name), { recursive: mac });
      }
    }
  };
}
