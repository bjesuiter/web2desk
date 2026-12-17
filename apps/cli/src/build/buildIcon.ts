import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { open, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';

import * as log from 'loglevel';

import { AppOptions } from '../../shared/lib/options/model';
import { PLACEHOLDER_APP_DIR } from '../constants';
import { getTempDir, MAX_ICON_BYTES } from '../helpers/helpers';
import {
  decodeIcon,
  encodeIcns,
  encodeIco,
  encodePng,
  encodeTrayPng,
  getIconFormat,
  IconPixels,
} from './iconCodecs';

const execFileAsync = promisify(execFile);

// The ICNS decoder supports at most a 1024 × 1024 representation.
const MAX_ICNS_EDGE = 1024;
const MAX_ICNS_RGBA_BYTES = 8 + MAX_ICNS_EDGE ** 2 * 4;

export function isMacTarget(options: AppOptions): boolean {
  return (
    options.packager.platform === 'darwin' ||
    options.packager.platform === 'mas'
  );
}

async function readIcon(filePath: string): Promise<Buffer> {
  const file = await open(filePath, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error('Icon input is not a regular file.');
    if (stat.size > MAX_ICON_BYTES) {
      throw new Error('Icon input exceeds 16 MiB.');
    }
    const bytes = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const result = await file.read(bytes, offset, bytes.length - offset);
      if (result.bytesRead === 0) break;
      offset += result.bytesRead;
    }
    if (offset !== stat.size) {
      throw new Error('Icon input changed while reading.');
    }
    return bytes.subarray(0, offset);
  } finally {
    await file.close();
  }
}

async function readIcns(
  appDirectory: string,
  filePath: string,
  mode: 'tray' | 'rgba' | 'validate',
): Promise<Buffer> {
  const decoder = path.join(appDirectory, '../lib/icns-wasm/index.cjs');
  const args = mode === 'tray' ? [filePath] : [filePath, `--${mode}`];
  const { stdout } = await execFileAsync(process.execPath, [decoder, ...args], {
    encoding: 'buffer',
    timeout: 10_000,
    killSignal: 'SIGKILL',
    maxBuffer: mode === 'rgba' ? MAX_ICNS_RGBA_BYTES : 512 * 1024,
    windowsHide: true,
  });
  return stdout;
}

function readIcnsPixels(bytes: Buffer): IconPixels {
  if (bytes.length < 8) throw new Error('Missing ICNS pixel dimensions.');
  const width = bytes.readUInt32LE(0);
  const height = bytes.readUInt32LE(4);
  const data = bytes.subarray(8);
  if (
    width === 0 ||
    height === 0 ||
    width > MAX_ICNS_EDGE ||
    height > MAX_ICNS_EDGE ||
    data.length !== width * height * 4
  ) {
    throw new Error('Invalid ICNS pixel output.');
  }
  return { width, height, data };
}

export async function decodeIcnsFile(
  filePath: string,
  appDirectory = PLACEHOLDER_APP_DIR,
): Promise<IconPixels> {
  return readIcnsPixels(await readIcns(appDirectory, filePath, 'rgba'));
}

function iconError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const failure = error as Error & { stderr?: Buffer; killed?: boolean };
  if (failure.killed) return 'The icon decoder exceeded its resource limit.';
  return failure.stderr?.toString().trim() || failure.message;
}

async function prepareMacIcns(
  options: AppOptions,
  filePath: string,
  wantsTray: boolean,
): Promise<Buffer | undefined> {
  if (!wantsTray) {
    await readIcns(options.packager.dir, filePath, 'validate');
    return undefined;
  }
  try {
    return await readIcns(options.packager.dir, filePath, 'tray');
  } catch (error: unknown) {
    // Exit status 2 means the file is unreadable or its ICNS envelope is invalid.
    if (error instanceof Error && 'code' in error && error.code === 2) {
      throw error;
    }
    log.warn(`Could not generate the macOS tray PNG. ${iconError(error)}`);
    return undefined;
  }
}

async function prepareIconFiles(
  options: AppOptions,
  inputPath: string,
  wantsTray: boolean,
): Promise<Buffer | undefined> {
  const input = await readIcon(inputPath);
  const format = getIconFormat(input);
  const target = isMacTarget(options)
    ? 'icns'
    : options.packager.platform === 'win32'
      ? 'ico'
      : 'png';
  const directory = getTempDir('iconconv');
  const iconPath = path.join(directory, `icon.${target}`);

  let pixels: IconPixels;
  if (format === 'icns') {
    const sourcePath = path.join(directory, 'icon.icns');
    await writeFile(sourcePath, input);
    if (target === 'icns') {
      const tray = await prepareMacIcns(options, sourcePath, wantsTray);
      options.packager.icon = sourcePath;
      return tray;
    }
    pixels = await decodeIcnsFile(sourcePath, options.packager.dir);
  } else {
    pixels = await decodeIcon(input);
  }

  const encoders = { icns: encodeIcns, ico: encodeIco, png: encodePng };
  await writeFile(
    iconPath,
    format === target ? input : await encoders[target](pixels),
  );
  options.packager.icon = iconPath;
  if (!wantsTray) return undefined;

  try {
    return await encodeTrayPng(pixels);
  } catch (error: unknown) {
    log.warn(`Could not generate the macOS tray PNG. ${iconError(error)}`);
    return undefined;
  }
}

/** Prepare the packager icon and optional macOS tray PNG before staging the app. */
export async function prepareIcon(
  options: AppOptions,
): Promise<Buffer | undefined> {
  const inputPath = options.packager.icon;
  const wantsTray = isMacTarget(options) && options.web2desk.tray !== 'false';
  options.packager.icon = undefined;

  let tray: Buffer | undefined;
  if (inputPath) {
    try {
      tray = await prepareIconFiles(options, inputPath, wantsTray);
    } catch (error: unknown) {
      log.warn(`Could not prepare icon "${inputPath}". ${iconError(error)}`);
    }
  }

  if (wantsTray && !tray) {
    log.warn('No macOS tray PNG available. Disabling the tray.');
    options.web2desk.tray = 'false';
  }
  return tray;
}
