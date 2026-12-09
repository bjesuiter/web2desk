import { execFile } from 'node:child_process';
import * as path from 'path';
import { promisify } from 'node:util';

import * as log from 'loglevel';

import { isOSX } from '../helpers/helpers';
import {
  convertToPng,
  convertToIco,
  convertToIcns,
} from '../helpers/iconShellHelpers';
import { AppOptions } from '../../shared/lib/options/model';

const execFileAsync = promisify(execFile);

function iconIsIco(iconPath: string): boolean {
  return path.extname(iconPath) === '.ico';
}

function iconIsPng(iconPath: string): boolean {
  return path.extname(iconPath) === '.png';
}

function iconIsIcns(iconPath: string): boolean {
  return path.extname(iconPath) === '.icns';
}

export function isMacTarget(options: AppOptions): boolean {
  return (
    options.packager.platform === 'darwin' ||
    options.packager.platform === 'mas'
  );
}

export async function prepareMacTrayIcon(
  options: AppOptions,
): Promise<Buffer | undefined> {
  if (!isMacTarget(options) || options.nativefier.tray === 'false') {
    return undefined;
  }

  const icon = options.packager.icon;
  if (!icon || !iconIsIcns(icon)) {
    log.warn(
      'No ICNS app icon available for the macOS tray. Disabling the tray.',
    );
    options.nativefier.tray = 'false';
    return undefined;
  }

  const decoder = path.join(options.packager.dir, '../lib/icns-wasm/index.cjs');
  try {
    const { stdout } = await execFileAsync(process.execPath, [decoder, icon], {
      encoding: 'buffer',
      timeout: 10_000,
      killSignal: 'SIGKILL',
      maxBuffer: 512 * 1024,
      windowsHide: true,
    });
    return stdout;
  } catch (error: unknown) {
    // Exit status 2 marks an unreadable file or invalid ICNS container.
    const failure = error as Error & {
      code?: number;
      stderr?: Buffer;
      killed?: boolean;
    };
    if (failure.code === 2) options.packager.icon = undefined;
    const reason = failure.killed
      ? 'the decoder was stopped after reaching a resource limit'
      : failure.stderr?.toString().trim() || failure.message;
    log.warn(
      `Could not generate the macOS tray PNG from ICNS "${icon}": ${reason}. Disabling the tray.`,
    );
    options.nativefier.tray = 'false';
    return undefined;
  }
}

/**
 * Will convert a `.png` icon to the appropriate arch format (if necessary),
 * and return adjusted options
 */
export function convertIconIfNecessary(options: AppOptions): void {
  if (!options.packager.icon) {
    log.debug('Option "icon" not set, skipping icon conversion.');
    return;
  }

  if (options.packager.platform === 'win32') {
    if (iconIsIco(options.packager.icon)) {
      log.debug(
        'Building for Windows and icon is already a .ico, no conversion needed',
      );
      return;
    }

    try {
      const iconPath = convertToIco(options.packager.icon);
      options.packager.icon = iconPath;
      return;
    } catch (err: unknown) {
      log.warn('Failed to convert icon to .ico, skipping.', err);
      return;
    }
  }

  if (options.packager.platform === 'linux') {
    if (iconIsPng(options.packager.icon)) {
      log.debug(
        'Building for Linux and icon is already a .png, no conversion needed',
      );
      return;
    }

    try {
      const iconPath = convertToPng(options.packager.icon);
      options.packager.icon = iconPath;
      return;
    } catch (err: unknown) {
      log.warn('Failed to convert icon to .png, skipping.', err);
      return;
    }
  }

  if (iconIsIcns(options.packager.icon)) {
    log.debug(
      'Building for macOS and icon is already a .icns, no conversion needed',
    );
    return;
  }

  if (!isOSX()) {
    log.warn(
      'Skipping icon conversion to .icns, conversion is only supported on macOS',
    );
    return;
  }

  try {
    options.packager.icon = convertToIcns(options.packager.icon);
  } catch (err: unknown) {
    log.warn('Failed to convert icon to .icns, skipping.', err);
    options.packager.icon = undefined;
  }
}
