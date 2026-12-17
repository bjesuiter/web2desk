import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { NtExecutable, NtExecutableResource, Resource } from 'resedit';

import { getOptionsFromExecutable } from './executableHelpers';
import { readWindowsExecutable } from './windowsExecutable';

function executable(...versions: Resource.VersionInfo[]): Buffer {
  const exe = NtExecutable.createEmpty(false, false);
  const resources = NtExecutableResource.from(exe);
  for (const version of versions)
    version.outputToResourceEntries(resources.entries);
  resources.outputResource(exe);
  return Buffer.from(exe.generate());
}

test('reads the first nonempty value per field across translations and resources', () => {
  const german = Resource.VersionInfo.create(
    1031,
    { productVersionMS: 65536 },
    [
      {
        lang: 1031,
        codepage: 1200,
        values: { ProductVersion: ' ', LegalCopyright: '© Büro  ' },
      },
      {
        lang: 1033,
        codepage: 1200,
        values: { ProductVersion: '2.0.1', LegalCopyright: 'Office' },
      },
    ],
  );
  const french = Resource.VersionInfo.create(1036, {}, [
    { lang: 1036, codepage: 1200, values: { FileVersion: '2.0.1.5' } },
  ]);
  expect(readWindowsExecutable(executable(german, french))).toEqual({
    arch: 'x64',
    appVersion: '2.0.1',
    buildVersion: '2.0.1.5',
    appCopyright: '© Büro',
  });
});

test('falls back to numeric versions when strings are missing', () => {
  const version = Resource.VersionInfo.create(
    0,
    {
      productVersionMS: 0x00010002,
      productVersionLS: 0x00030004,
      fileVersionMS: 0x80000005,
      fileVersionLS: 6,
    },
    [],
  );
  expect(readWindowsExecutable(executable(version))).toMatchObject({
    appVersion: '1.2.3.4',
    buildVersion: '32768.5.0.6',
  });
});

test('keeps the architecture when version information is absent or corrupt', () => {
  expect(readWindowsExecutable(executable())).toEqual({ arch: 'x64' });
  const bytes = executable(Resource.VersionInfo.createEmpty());
  const offset = bytes.indexOf('VS_VERSION_INFO', 0, 'utf16le');
  expect(offset).toBeGreaterThan(0);
  bytes[offset] = 0;
  expect(readWindowsExecutable(bytes)).toEqual({ arch: 'x64' });
  expect(readWindowsExecutable(Buffer.alloc(10))).toEqual({});
});

test('keeps saved options and omits an inferred duplicate build version', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'web2desk-pe-'));
  try {
    const dir = path.join(root, 'resources', 'app');
    const version = Resource.VersionInfo.create(1033, {}, [
      {
        lang: 1033,
        codepage: 1200,
        values: {
          ProductVersion: '1.2.3',
          FileVersion: '1.2.3',
          LegalCopyright: 'Original',
        },
      },
    ]);
    fs.writeFileSync(path.join(root, 'Example.EXE'), executable(version));
    const inferred = getOptionsFromExecutable(dir, { name: 'Example' });
    expect(inferred.appVersion).toBe('1.2.3');
    expect(inferred.buildVersion).toBeUndefined();
    const saved = {
      name: 'Example',
      arch: 'arm64',
      appVersion: '2',
      buildVersion: '2',
      appCopyright: 'Saved',
    };
    expect(getOptionsFromExecutable(dir, saved)).toMatchObject(saved);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
