import * as fs from 'fs';
import * as path from 'path';

import * as log from 'loglevel';

import { Web2DeskOptions } from '../../../shared/lib/options/model';
import { readWindowsExecutable } from './windowsExecutable';

function getExecutableArch(
  exeBytes: Uint8Array,
  platform: string,
): string | undefined {
  switch (platform) {
    case 'linux':
      // https://en.wikipedia.org/wiki/Executable_and_Linkable_Format#File_header
      switch (exeBytes[0x12]) {
        case 0x03:
          return 'ia32';
        case 0x28:
          return 'armv7l';
        case 0x3e:
          return 'x64';
        case 0xb7:
          return 'arm64';
        default:
          return undefined;
      }
    case 'darwin':
    case 'mas':
      // https://opensource.apple.com/source/xnu/xnu-2050.18.24/EXTERNAL_HEADERS/mach-o/loader.h
      switch ((exeBytes[0x04] << 8) + exeBytes[0x05]) {
        case 0x0700:
          return 'x64';
        case 0x0c00:
          return 'arm64';
        default:
          return undefined;
      }
    default:
      return undefined;
  }
}

export function getOptionsFromExecutable(
  appResourcesDir: string,
  priorOptions: Web2DeskOptions,
): Web2DeskOptions {
  const newOptions: Web2DeskOptions = { ...priorOptions };
  if (!newOptions.name) {
    throw new Error(
      'Can not extract options from executable with no name specified.',
    );
  }
  const name: string = newOptions.name;
  let executablePath: string | undefined = undefined;

  const appRoot = path.resolve(path.join(appResourcesDir, '..', '..'));
  const children = fs.readdirSync(appRoot, { withFileTypes: true });
  const looksLikeMacOS =
    children.filter((c) => c.name === 'MacOS' && c.isDirectory()).length > 0;
  const looksLikeWindows =
    !looksLikeMacOS &&
    children.filter((c) => c.name.toLowerCase().endsWith('.exe') && c.isFile())
      .length > 0;
  const looksLikeLinux =
    children.filter((c) => c.name.toLowerCase().endsWith('.so') && c.isFile())
      .length > 0;

  if (looksLikeMacOS) {
    log.debug('This looks like a MacOS app...');
    if (newOptions.platform === undefined) {
      newOptions.platform =
        children.filter((c) => c.name === 'Library' && c.isDirectory()).length >
        0
          ? 'mas'
          : 'darwin';
    }
    executablePath = path.join(
      appRoot,
      'MacOS',
      fs.readdirSync(path.join(appRoot, 'MacOS'))[0],
    );
  } else if (looksLikeWindows) {
    log.debug('This looks like a Windows app...');

    if (newOptions.platform === undefined) {
      newOptions.platform = 'win32';
    }
    const executable = children.find(
      (c) => c.name.toLowerCase() === `${name.toLowerCase()}.exe` && c.isFile(),
    );
    if (executable) executablePath = path.join(appRoot, executable.name);
  } else if (looksLikeLinux) {
    log.debug('This looks like a Linux app...');
    if (newOptions.platform === undefined) {
      newOptions.platform = 'linux';
    }
    executablePath = path.join(
      appRoot,
      children.filter((c) => c.name == name && c.isFile())[0].name,
    );
  }

  if (!executablePath || !newOptions.platform) {
    throw Error(
      `Could not find executablePath or platform of app in ${appRoot}`,
    );
  }

  log.debug(`Executable path: ${executablePath}`);

  if (looksLikeWindows) {
    const info = readWindowsExecutable(fs.readFileSync(executablePath));
    newOptions.arch ??= info.arch;
    newOptions.appVersion ??= info.appVersion;
    newOptions.appCopyright ??= info.appCopyright;
    // Packager defaults FileVersion to ProductVersion.
    if (info.buildVersion !== newOptions.appVersion) {
      newOptions.buildVersion ??= info.buildVersion;
    }
  } else if (newOptions.arch === undefined) {
    newOptions.arch = getExecutableArch(
      fs.readFileSync(executablePath),
      newOptions.platform,
    );
  }
  if (newOptions.arch === undefined) {
    throw Error(`Could not determine platform / arch of app in ${appRoot}`);
  }

  return newOptions;
}
