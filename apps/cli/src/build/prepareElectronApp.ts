import * as crypto from 'crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'path';

import * as log from 'loglevel';

import { copyAppFiles } from './copyAppFiles';
import { generateRandomSuffix } from '../helpers/helpers';
import {
  AppOptions,
  OutputOptions,
  PackageJSON,
} from '../../shared/lib/options/model';
import { parseJson } from '../utils/parseUtils';
import { DEFAULT_APP_NAME } from '../constants';

/**
 * Only picks certain app args to pass to web2desk.json
 */
function pickElectronAppArgs(options: AppOptions): OutputOptions {
  return {
    accessibilityPrompt: options.web2desk.accessibilityPrompt,
    alwaysOnTop: options.web2desk.alwaysOnTop,
    appBundleId: options.packager.appBundleId,
    appCategoryType: options.packager.appCategoryType,
    appCopyright: options.packager.appCopyright,
    appVersion: options.packager.appVersion,
    arch: options.packager.arch,
    asar: options.packager.asar,
    backgroundColor: options.web2desk.backgroundColor,
    basicAuthPassword: options.web2desk.basicAuthPassword,
    basicAuthUsername: options.web2desk.basicAuthUsername,
    blockExternalUrls: options.web2desk.blockExternalUrls,
    bounce: options.web2desk.bounce,
    browserwindowOptions: options.web2desk.browserwindowOptions,
    buildDate: new Date().getTime(),
    buildVersion: options.packager.buildVersion,
    clearCache: options.web2desk.clearCache,
    counter: options.web2desk.counter,
    crashReporter: options.web2desk.crashReporter,
    darwinDarkModeSupport: options.packager.darwinDarkModeSupport,
    derefSymlinks: options.packager.derefSymlinks,
    disableContextMenu: options.web2desk.disableContextMenu,
    disableDevTools: options.web2desk.disableDevTools,
    disableGpu: options.web2desk.disableGpu,
    disableOldBuildWarning: options.web2desk.disableOldBuildWarning,
    diskCacheSize: options.web2desk.diskCacheSize,
    download: options.packager.download,
    electronVersionUsed: options.packager.electronVersion,
    enableEs3Apis: options.web2desk.enableEs3Apis,
    executableName: options.packager.executableName,
    fastQuit: options.web2desk.fastQuit,
    fileDownloadOptions: options.web2desk.fileDownloadOptions,
    flashPluginDir: options.web2desk.flashPluginDir,
    fullScreen: options.web2desk.fullScreen,
    globalShortcuts: options.web2desk.globalShortcuts,
    height: options.web2desk.height,
    helperBundleId: options.packager.helperBundleId,
    hideWindowFrame: options.web2desk.hideWindowFrame,
    ignoreCertificate: options.web2desk.ignoreCertificate,
    ignoreGpuBlacklist: options.web2desk.ignoreGpuBlacklist,
    insecure: options.web2desk.insecure,
    internalUrls: options.web2desk.internalUrls,
    isUpgrade: options.packager.upgrade,
    junk: options.packager.junk,
    lang: options.web2desk.lang,
    maximize: options.web2desk.maximize,
    maxHeight: options.web2desk.maxHeight,
    maxWidth: options.web2desk.maxWidth,
    minHeight: options.web2desk.minHeight,
    minWidth: options.web2desk.minWidth,
    name: options.packager.name ?? DEFAULT_APP_NAME,
    web2deskVersion: options.web2desk.web2deskVersion,
    noSandbox: options.web2desk.noSandbox,
    osxNotarize: options.packager.osxNotarize,
    osxSign: options.packager.osxSign,
    portable: options.packager.portable,
    processEnvs: options.web2desk.processEnvs,
    protocols: options.packager.protocols,
    proxyRules: options.web2desk.proxyRules,
    prune: options.packager.prune,
    quiet: options.packager.quiet,
    showMenuBar: options.web2desk.showMenuBar,
    singleInstance: options.web2desk.singleInstance,
    strictInternalUrls: options.web2desk.strictInternalUrls,
    targetUrl: options.packager.targetUrl,
    titleBarStyle: options.web2desk.titleBarStyle,
    tray: options.web2desk.tray,
    usageDescription: options.packager.usageDescription,
    userAgent: options.web2desk.userAgent,
    userAgentHonest: options.web2desk.userAgentHonest,
    versionString: options.web2desk.versionString,
    width: options.web2desk.width,
    widevine: options.web2desk.widevine,
    win32metadata: options.packager.win32metadata,
    x: options.web2desk.x,
    y: options.web2desk.y,
    zoom: options.web2desk.zoom,
    // OLD_BUILD_WARNING_TEXT is an undocumented env. var to let *packagers*
    // tweak the message shown on warning about an old build, to something
    // more tailored to their audience (who might not even know Web2Desk).
    // See https://github.com/kelyvin/Google-Messages-For-Desktop/issues/34#issuecomment-812731144
    // and https://github.com/nativefier/nativefier/issues/1131#issuecomment-812646988
    oldBuildWarningText: process.env.OLD_BUILD_WARNING_TEXT || '',
  };
}

async function maybeCopyScripts(
  srcs: string[] | undefined,
  dest: string,
): Promise<void> {
  if (!srcs || srcs.length === 0) {
    log.debug('No files to inject, skipping copy.');
    return;
  }

  const supportedInjectionExtensions = ['.css', '.js'];

  log.debug(`Copying ${srcs.length} files to inject in app.`);
  for (const src of srcs) {
    if (!existsSync(src)) {
      throw new Error(
        `File ${src} not found. Note that Web2Desk expects *local* files, not URLs.`,
      );
    }

    if (supportedInjectionExtensions.indexOf(path.extname(src)) < 0) {
      log.warn('Skipping unsupported injection file', src);
      continue;
    }

    const postFixHash = generateRandomSuffix();
    const destFileName = `inject-${postFixHash}${path.extname(src)}`;
    const destPath = path.join(dest, 'inject', destFileName);
    log.debug(`Copying injection file "${src}" to "${destPath}"`);
    await copyAppFiles(src, destPath);
  }
}

/**
 * Use a basic 6-character hash to prevent collisions. The hash is deterministic url & name,
 * so that an upgrade (same URL) of an app keeps using the same appData folder.
 * Warning! Changing this normalizing & hashing will change the way appNames are generated,
 *          changing appData folder, and users will get logged out of their apps after an upgrade.
 * @internal Exported for unit tests.
 */
export function normalizeAppName(
  appName: string,
  url: string,
  namespace = 'web2desk',
): string {
  const hash = crypto.createHash('md5');
  hash.update(url);
  const postFixHash = hash.digest('hex').substring(0, 6);
  const normalized = appName
    .toLowerCase()
    .replace(/[,:.]/g, '')
    .replace(/[\s_]/g, '-');
  return `${normalized}-${namespace}-${postFixHash}`;
}

function configureAppPackage(
  appPath: string,
  name: string,
  url: string,
  namespace: string,
  sourceMaps: boolean,
): string {
  const packageJsonPath = path.join(appPath, '/package.json');
  const packageJson = parseJson<PackageJSON>(
    readFileSync(packageJsonPath).toString(),
  );
  if (!packageJson) {
    throw new Error(`Could not load package.json from ${packageJsonPath}`);
  }
  const normalizedAppName = normalizeAppName(name, url, namespace);
  packageJson.name = normalizedAppName;
  // Skip the native source map bootstrap entirely in production.
  if (!sourceMaps) packageJson.main = 'lib/app.js';
  log.debug(`Updating ${packageJsonPath} 'name' field to ${normalizedAppName}`);

  writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2));

  return normalizedAppName;
}

/**
 * Creates a temporary directory, copies the './app folder' inside,
 * and adds a text file with the app configuration.
 */
export async function prepareElectronApp(
  src: string,
  dest: string,
  options: AppOptions,
  {
    legacyIdentity,
    sourceMaps,
  }: { legacyIdentity: boolean; sourceMaps: boolean },
): Promise<void> {
  log.debug(`Copying electron app from ${src} to ${dest}`);
  try {
    await copyAppFiles(src, dest);
  } catch (err: unknown) {
    throw `Error copying electron app from ${src} to temp dir ${dest}. Error: ${
      (err as Error).message
    }`;
  }

  if (!sourceMaps) {
    // The development bundles embed their maps for use inside ASAR.
    for (const file of ['app.js', 'preload.js']) {
      const bundle = path.join(dest, 'lib', file);
      const js = await fs.readFile(bundle);
      const marker = js.lastIndexOf('\n//# sourceMappingURL=data:');
      if (marker >= 0) await fs.truncate(bundle, marker + 1);
    }
  }

  // Preserve the profile directory and bundle ID on every subsequent upgrade.
  const namespace = legacyIdentity ? 'nativefier' : 'web2desk';
  const normalizedAppName = configureAppPackage(
    dest,
    options.packager.name as string,
    options.packager.targetUrl,
    namespace,
    sourceMaps,
  );
  options.packager.appBundleId = `com.electron.${namespace}.${normalizedAppName}`;

  const appJsonPath = path.join(dest, '/web2desk.json');
  const pickedOptions = pickElectronAppArgs(options);
  log.debug(`Writing app config to ${appJsonPath}`, pickedOptions);
  await fs.writeFile(appJsonPath, JSON.stringify(pickedOptions));

  if (options.web2desk.bookmarksMenu) {
    const bookmarksJsonPath = path.join(dest, '/bookmarks.json');
    try {
      await copyAppFiles(options.web2desk.bookmarksMenu, bookmarksJsonPath);
    } catch (err: unknown) {
      log.error('Error copying bookmarks menu config file.', err);
    }
  }

  try {
    await maybeCopyScripts(options.web2desk.inject, dest);
  } catch (err: unknown) {
    log.error('Error copying injection files.', err);
  }
}
