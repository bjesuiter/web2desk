import * as fs from 'node:fs/promises';
import { existsSync, lstatSync } from 'node:fs';
import * as path from 'path';

import * as log from 'loglevel';

import { copyAppFiles } from './copyAppFiles';
import { isMacTarget, prepareIcon } from './buildIcon';
import { getTempDir, isWindows, isWindowsAdmin } from '../helpers/helpers';
import { useOldAppOptions, findUpgradeApp } from '../helpers/upgrade/upgrade';
import { AppOptions, RawOptions } from '../../shared/lib/options/model';
import { getOptions } from '../options/optionsMain';
import { prepareElectronApp } from './prepareElectronApp';
import { getElectronDownloadOptions } from './electronChecksums';
import { electronLocaleHook } from './electronLocales';

/**
 * For Windows & Linux, we have to copy over the icon to the resources/app
 * folder, which the BrowserWindow is hard-coded to read the icon from
 */
async function copyIconsIfNecessary(
  options: AppOptions,
  appPath: string,
  trayIcon: Buffer | undefined,
): Promise<void> {
  if (isMacTarget(options)) {
    if (trayIcon) await fs.writeFile(path.join(appPath, 'icon.png'), trayIcon);
    return;
  }

  log.debug('Copying icons if necessary');
  if (!options.packager.icon) {
    log.debug('No icon specified in options; aborting');
    return;
  }

  // windows & linux: put the icon file into the app
  const destFileName = `icon${path.extname(options.packager.icon)}`;
  const destIconPath = path.join(appPath, destFileName);

  log.debug(`Copying icon ${options.packager.icon} to`, destIconPath);
  await copyAppFiles(options.packager.icon, destIconPath);
}

/**
 * Checks the app path array to determine if packaging completed successfully
 */
function getAppPath(appPath: string | string[]): string | undefined {
  if (!Array.isArray(appPath)) {
    return appPath;
  }

  if (appPath.length === 0) {
    return undefined; // directory already exists and `--overwrite` not set
  }

  if (appPath.length > 1) {
    log.warn(
      'Warning: This should not be happening, packaged app path contains more than one element:',
      appPath,
    );
  }

  return appPath[0];
}

async function removeLegacySourceMaps(resources: string): Promise<void> {
  const lib = path.join(resources, 'lib');
  if (!lstatSync(lib, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const script of ['main.js', 'preload.js']) {
    const file = path.join(lib, script + '.map');
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    // Keep unrelated files even if they happen to have the same name.
    const contents = await fs.readFile(file, 'utf8');
    let map: { version?: number; file?: string } | null;
    try {
      map = JSON.parse(contents) as typeof map;
    } catch {
      continue;
    }
    if (map?.version === 3 && map.file === script) await fs.unlink(file);
  }
}

function isUpgrade(rawOptions: RawOptions): boolean {
  if (
    rawOptions.upgrade !== undefined &&
    typeof rawOptions.upgrade === 'string' &&
    rawOptions.upgrade !== ''
  ) {
    rawOptions.upgradeFrom = rawOptions.upgrade;
    rawOptions.upgrade = true;
    return true;
  }
  return false;
}

function getOSRunHelp(platform?: string): string {
  if (platform === 'win32') {
    return `the contained .exe file.`;
  } else if (platform === 'linux') {
    return `the contained executable file (prefixing with ./ if necessary)\nMenu/desktop shortcuts are up to you, because Web2Desk cannot know where you're going to move the app. Search for "linux .desktop file" for help, or see https://wiki.archlinux.org/index.php/Desktop_entries`;
  } else if (platform === 'darwin') {
    return `the app bundle.`;
  }
  return '';
}

export async function buildWeb2DeskApp(
  rawOptions: RawOptions,
): Promise<string> {
  // early-suppress potential logging before full options handling
  if (rawOptions.quiet) {
    log.setLevel('silent');
  }

  log.info(
    '\nHi! With help from AI, I was able to keep Nativefier going as Web2Desk and update it to a current version of Electron.\n' +
      'Please report issues at https://github.com/bjesuiter/web2desk/issues\n' +
      'Many thanks to Goh Jia Hao, the original author, and the Nativefier project!\n' +
      'https://github.com/nativefier/nativefier\n',
  );

  log.info('\nProcessing options...');

  // Debug artifacts must be requested on each build, including upgrades.
  const sourceMaps = rawOptions.sourceMaps === true;
  let legacyIdentity = false;
  let upgradeResources: string | undefined;
  let finalOutDirectory = rawOptions.out ?? process.cwd();

  if (isUpgrade(rawOptions)) {
    log.debug('Attempting to upgrade from', rawOptions.upgradeFrom);
    const oldApp = findUpgradeApp(rawOptions.upgradeFrom as string);
    if (!oldApp) {
      throw new Error(
        `Could not find an existing Web2Desk app in "${rawOptions.upgradeFrom as string}"`,
      );
    }
    legacyIdentity = oldApp.legacyIdentity;
    rawOptions = useOldAppOptions(rawOptions, oldApp);
    if (rawOptions.out === undefined && rawOptions.overwrite) {
      finalOutDirectory = oldApp.appRoot;
      upgradeResources = oldApp.appResourcesDir;
      rawOptions.out = getTempDir('appUpgrade', 0o755);
    }
  }
  log.debug('rawOptions', rawOptions);

  const options = await getOptions(rawOptions);
  log.debug('options', options);

  if (options.packager.platform === 'darwin' && isWindows()) {
    // electron-packager has to extract the desired electron package for the target platform.
    // For a target platform of Mac, this zip file contains symlinks. And on Windows, extracting
    // files that are symlinks need Admin permissions. So we'll check if the user is an admin, and
    // fail early if not.
    // For reference
    // https://github.com/electron/electron-packager/issues/933
    // https://github.com/electron/electron-packager/issues/1194
    // https://github.com/electron/electron/issues/11094
    if (!isWindowsAdmin()) {
      throw new Error(
        'Building an app with a target platform of Mac on a Windows machine requires admin priveleges to perform. Please rerun this command in an admin command prompt.',
      );
    }
  }

  log.info('\nConverting icons...');
  const trayIcon = await prepareIcon(options);

  log.info('\nPreparing Electron app...');
  const tmpPath = getTempDir('app', 0o755);
  await prepareElectronApp(options.packager.dir, tmpPath, options, {
    legacyIdentity,
    sourceMaps,
  });

  options.packager.dir = tmpPath;
  await copyIconsIfNecessary(options, tmpPath, trayIcon);

  options.packager.quiet = !rawOptions.verbose;

  log.info(
    "\nPackaging... This will take a few seconds, maybe minutes if the requested Electron isn't cached yet...",
  );
  const { initializeProxy } = await import('@electron/get');
  initializeProxy();
  const { packager } = await import('@electron/packager');
  // Packager validates targets at runtime. Keep accepting string values from the API.
  type PackagerOptions = Parameters<typeof packager>[0];
  const { arch, platform } = options.packager;
  const appPathArray = await packager({
    ...options.packager,
    afterExtract:
      rawOptions.electronLocales === undefined
        ? []
        : [electronLocaleHook(rawOptions.electronLocales)],
    arch: arch as PackagerOptions['arch'],
    platform: platform as PackagerOptions['platform'],
    download: await getElectronDownloadOptions(options.packager),
  });

  log.info('\nFinalizing build...');
  let appPath = getAppPath(appPathArray);

  if (!appPath) {
    throw new Error('App Path could not be determined.');
  }

  if (
    options.packager.upgrade &&
    options.packager.upgradeFrom &&
    options.packager.overwrite
  ) {
    if (options.packager.platform === 'darwin') {
      try {
        // This is needed due to a funky thing that happens when copying Squirrel.framework
        // over where it gets into a circular file reference somehow.
        await fs.rm(
          path.join(
            finalOutDirectory,
            `${options.packager.name ?? ''}.app`,
            'Contents',
            'Frameworks',
          ),
          { recursive: true, force: true },
        );
      } catch (err: unknown) {
        log.warn(
          'Encountered an error when attempting to pre-delete old frameworks:',
          err,
        );
      }
      await copyAppFiles(
        path.join(appPath, `${options.packager.name ?? ''}.app`),
        path.join(finalOutDirectory, `${options.packager.name ?? ''}.app`),
        {
          force: options.packager.overwrite,
          preserveTimestamps: true,
        },
      );
    } else {
      await copyAppFiles(appPath, finalOutDirectory, {
        force: options.packager.overwrite,
        preserveTimestamps: true,
      });
      const version = options.packager.electronVersion ?? '';
      if (Number.parseInt(version.replace(/^v/, ''), 10) >= 44) {
        // The new runtime links ANGLE statically. The overlay copy leaves the
        // previous runtime's shared libraries behind if the new one omits them.
        const extension = options.packager.platform === 'win32' ? 'dll' : 'so';
        for (const library of ['libEGL', 'libGLESv2']) {
          const filename = `${library}.${extension}`;
          if (!existsSync(path.join(appPath, filename))) {
            await fs.rm(path.join(finalOutDirectory, filename), {
              force: true,
            });
          }
        }
      }
    }
    // The overlay copy leaves old generated files behind.
    if (
      upgradeResources &&
      existsSync(path.join(upgradeResources, 'web2desk.json'))
    ) {
      await removeLegacySourceMaps(upgradeResources);
      if (legacyIdentity) {
        const legacyConfig = path.join(upgradeResources, 'nativefier.json');
        await fs.unlink(legacyConfig).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
    }
    await fs.rm(appPath, { recursive: true, force: true });
    appPath = finalOutDirectory;
  }

  const osRunHelp = getOSRunHelp(options.packager.platform);
  log.info(
    `App built to ${appPath}, move to wherever it makes sense for you and run ${osRunHelp}`,
  );

  return appPath;
}
