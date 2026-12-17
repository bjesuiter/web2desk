import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { DEFAULT_ELECTRON_VERSION } from './constants';
import { getTempDir, isWindowsAdmin } from './helpers/helpers';
import { getChromeVersionForElectronVersion } from './infer/browsers/inferChromeVersion';
import { getLatestFirefoxVersion } from './infer/browsers/inferFirefoxVersion';
import { getLatestSafariVersion } from './infer/browsers/inferSafariVersion';
import { inferArch } from './infer/inferOs';
import { buildWeb2DeskApp } from './main';
import { userAgent } from './options/fields/userAgent';
import {
  GlobalShortcut,
  Web2DeskOptions,
  RawOptions,
} from '../shared/lib/options/model';
import { parseJson } from './utils/parseUtils';

vi.mock(import('./constants.js'), async (importOriginal) => ({
  ...(await importOriginal()),
  // The CLI source is tested directly, but packages the staged Electron app.
  PLACEHOLDER_APP_DIR: path.resolve(__dirname, '../../../dist/cli/app'),
}));

const TEST_TARGET_URL = 'https://www.w3.org/';
const TEST_EXPECTED_NAME = 'W3C';

async function checkApp(
  appRoot: string,
  inputOptions: RawOptions,
): Promise<void> {
  const arch = inputOptions.arch ? inputOptions.arch : inferArch();
  const expectedName = TEST_EXPECTED_NAME;

  if (inputOptions.out !== undefined) {
    expect(
      path.join(
        inputOptions.out,
        `${expectedName}-${inputOptions.platform as string}-${arch}`,
      ),
    ).toBe(appRoot);
  }

  let relativeResourcesDir = 'resources';

  if (inputOptions.platform === 'darwin') {
    relativeResourcesDir = path.join(
      `${expectedName}.app`,
      'Contents',
      'Resources',
    );
  }

  const appPath = path.join(appRoot, relativeResourcesDir, 'app');

  const lib = path.join(appPath, 'lib');
  expect(fs.readdirSync(lib).filter((file) => file.endsWith('.map'))).toEqual(
    [],
  );
  expect(
    fs
      .readFileSync(path.join(lib, 'app.js'), 'utf8')
      .includes('//# sourceMappingURL=data:'),
  ).toBe(inputOptions.sourceMaps ?? false);

  const configPath = path.join(appPath, 'web2desk.json');
  const web2deskConfig: Web2DeskOptions | undefined =
    parseJson<Web2DeskOptions>(fs.readFileSync(configPath).toString());
  expect(web2deskConfig).not.toBeUndefined();

  expect(inputOptions.targetUrl).toBe(web2deskConfig?.targetUrl);

  // Test name inferring
  expect(web2deskConfig?.name).toBe(expectedName);

  // Test icon writing
  const iconFile =
    inputOptions.platform === 'darwin'
      ? path.join('..', 'electron.icns')
      : inputOptions.platform === 'linux'
        ? 'icon.png'
        : 'icon.ico';
  const iconPath = path.join(appPath, iconFile);
  expect(fs.existsSync(iconPath)).toEqual(true);
  expect(fs.statSync(iconPath).size).toBeGreaterThan(1000);

  // Test arch
  if (inputOptions.arch !== undefined) {
    expect(inputOptions.arch).toEqual(web2deskConfig?.arch);
  } else {
    expect(os.arch()).toEqual(web2deskConfig?.arch);
  }

  // Test electron version
  expect(web2deskConfig?.electronVersionUsed).toBe(
    inputOptions.electronVersion || DEFAULT_ELECTRON_VERSION,
  );
  expect(web2deskConfig?.noSandbox).toBe(inputOptions.noSandbox ?? false);

  // Test user agent
  if (inputOptions.userAgent) {
    const translatedUserAgent = await userAgent({
      packager: {
        platform: inputOptions.platform,
        electronVersion:
          inputOptions.electronVersion || DEFAULT_ELECTRON_VERSION,
      },
      web2desk: { userAgent: inputOptions.userAgent },
    });
    inputOptions.userAgent = translatedUserAgent || inputOptions.userAgent;
  }

  expect(web2deskConfig?.userAgent).toEqual(inputOptions.userAgent);

  // Test lang
  expect(web2deskConfig?.lang).toEqual(inputOptions.lang);

  // Test global shortcuts
  if (inputOptions.globalShortcuts) {
    let shortcutData: GlobalShortcut[] | undefined = [];

    if (typeof inputOptions.globalShortcuts === 'string') {
      shortcutData = parseJson<GlobalShortcut[]>(
        fs.readFileSync(inputOptions.globalShortcuts, 'utf8'),
      );
    } else {
      shortcutData = inputOptions.globalShortcuts;
    }

    expect(web2deskConfig?.globalShortcuts).toStrictEqual(shortcutData);
  }
}

test('the Electron bundle maps startup errors to TypeScript', () => {
  const result = spawnSync(
    process.execPath,
    [
      '--eval',
      `
        const commandLine = { hasSwitch() { throw new Error('startup probe'); } };
        require.cache[require.resolve('electron')] = { exports: { app: { commandLine } } };
        require('./app');
      `,
    ],
    { cwd: path.resolve(__dirname, '../../../dist/cli'), encoding: 'utf8' },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Error: startup probe');
  expect(result.stderr).toMatch(/app\.ts:\d+:\d+/);
});

test('the CLI loads source maps before running commands', () => {
  const probe = `
    import { findSourceMap } from 'node:module';
    import { resolve } from 'node:path';
    process.on('exit', () => {
      const map = findSourceMap(resolve('lib/runCli.js'));
      if (!map?.payload.sources.some(source => source.endsWith('/runCli.ts'))) {
        throw new Error('Missing CLI source map');
      }
    });
  `;
  execFileSync(
    process.execPath,
    [
      '--import',
      `data:text/javascript,${encodeURIComponent(probe)}`,
      'lib/cli.js',
      '--version',
    ],
    { cwd: path.resolve(__dirname, '../../../dist/cli') },
  );
});

test('the staged package exposes the builder to ESM and CommonJS scripts', () => {
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `
        import assert from 'node:assert/strict';
        import { createRequire, getSourceMapsSupport } from 'node:module';

        const maps = getSourceMapsSupport();
        const prepare = Error.prepareStackTrace;
        const { buildWeb2DeskApp } = await import('web2desk');
        assert.deepEqual(getSourceMapsSupport(), maps);
        assert.equal(Error.prepareStackTrace, prepare);

        const api = createRequire(import.meta.url)('web2desk');
        assert.equal(api.buildWeb2DeskApp, buildWeb2DeskApp);
        assert.equal(typeof api.default, 'function');
        const options = Object.freeze({ upgrade: 'lib' });
        await assert.rejects(buildWeb2DeskApp(options), /Could not find an existing Web2Desk app/);
      `,
    ],
    { cwd: path.resolve(__dirname, '../../../dist/cli') },
  );
});

describe('Web2Desk', { timeout: 300000 }, () => {
  test.each(['darwin', 'linux'])(
    'builds a Web2Desk app for platform %s',
    async (platform) => {
      const tempDirectory = getTempDir('integtest');
      const options: RawOptions = {
        lang: 'en-US',
        out: tempDirectory,
        overwrite: true,
        platform,
        targetUrl: TEST_TARGET_URL,
      };
      const appPath = await buildWeb2DeskApp(options);
      expect(appPath).not.toBeUndefined();
      await checkApp(appPath, options);
    },
  );
});

const macTrayTest =
  process.platform === 'win32' && !isWindowsAdmin() ? test.skip : test;

macTrayTest(
  'packages a rectangular JPEG XL as a macOS ICNS and padded tray PNG',
  async () => {
    const { Image } = await import('imagescript');
    const root = getTempDir('mac-jxl');
    const icon = path.join(root, 'artwork.jxl');
    const artwork = new Image(32, 16).fill(0xc0402080);
    fs.writeFileSync(icon, await artwork.encodeJXL({ quality: 100 }));

    const appRoot = await buildWeb2DeskApp({
      name: 'Portable Icon',
      platform: 'darwin',
      targetUrl: 'https://example.com/',
      out: root,
      icon,
      tray: 'true',
    });
    const resources = path.join(
      appRoot,
      'Portable Icon.app',
      'Contents',
      'Resources',
    );
    const icns = fs.readFileSync(path.join(resources, 'electron.icns'));
    expect(icns.toString('ascii', 0, 4)).toBe('icns');
    expect(icns.readUInt32BE(4)).toBe(icns.length);
    const tags = [];
    for (let offset = 8; offset < icns.length;) {
      const length = icns.readUInt32BE(offset + 4);
      expect(length).toBeGreaterThanOrEqual(8);
      expect(offset + length).toBeLessThanOrEqual(icns.length);
      tags.push(icns.toString('ascii', offset, offset + 4));
      offset += length;
    }
    expect(tags).toEqual(
      expect.arrayContaining(['ic11', 'ic12', 'ic13', 'ic14', 'ic10']),
    );

    const tray = await Image.decode(
      fs.readFileSync(path.join(resources, 'app/icon.png')),
    );
    expect([tray.width, tray.height]).toEqual([256, 256]);
    expect(
      [63, 64, 191, 192].map((y) => tray.bitmap[(y * 256 + 128) * 4 + 3]),
    ).toEqual([0, 128, 128, 0]);
    const center = (128 * tray.width + 128) * 4;
    const color = tray.bitmap.subarray(center, center + 3);
    expect(
      [192, 64, 32].every((value, i) => Math.abs(color[i] - value) <= 1),
    ).toBe(true);
  },
  120_000,
);

test('packages a legacy ICNS as Linux PNG at native resolution with alpha', async () => {
  const root = getTempDir('linux-icns');
  const appRoot = await buildWeb2DeskApp({
    name: 'Legacy Icon',
    platform: 'linux',
    targetUrl: 'https://example.com/',
    out: root,
    icon: path.join(
      __dirname,
      '../../../packages/icns-wasm/fixtures/legacy.icns',
    ),
  });
  const { Image } = await import('imagescript');
  const png = await Image.decode(
    fs.readFileSync(path.join(appRoot, 'resources/app/icon.png')),
  );
  expect([png.width, png.height]).toEqual([16, 16]);
  expect([0, 6, 12].map((x) => png.bitmap[x * 4 + 3])).toEqual([0, 128, 255]);
  expect([...png.bitmap.subarray(48, 52)]).toEqual([192, 64, 32, 255]);
}, 120_000);

macTrayTest.each([
  { tray: 'true', malformed: false, expectedTray: 'true' },
  { tray: 'false', malformed: false, expectedTray: 'false' },
  { tray: 'start-in-tray', malformed: true, expectedTray: 'false' },
] as const)(
  'packages an ICNS with tray=$tray and malformed=$malformed',
  async ({ tray, malformed, expectedTray }) => {
    const root = getTempDir('mac-tray');
    const icon = path.join(root, 'custom.icns');
    const input = malformed
      ? Buffer.from('not an icns')
      : fs.readFileSync(
          path.join(__dirname, '../../../packages/icns-wasm/fixtures/png.icns'),
        );
    fs.writeFileSync(icon, input, { mode: 0o444 });

    const appRoot = await buildWeb2DeskApp({
      name: 'Tray Test',
      platform: 'darwin',
      targetUrl: 'https://example.com/',
      out: root,
      icon,
      tray,
    });
    const resources = path.join(
      appRoot,
      'Tray Test.app',
      'Contents',
      'Resources',
    );
    const config = parseJson<Web2DeskOptions>(
      fs.readFileSync(path.join(resources, 'app/web2desk.json'), 'utf8'),
    );
    expect(config?.tray).toBe(expectedTray);
    expect(fs.readFileSync(icon)).toEqual(input);
    expect(fs.existsSync(path.join(root, 'tray-icon.png'))).toBe(false);
    const appIcon = fs.readFileSync(path.join(resources, 'electron.icns'));
    if (malformed) expect(appIcon.subarray(0, 4).toString()).toBe('icns');
    else expect(appIcon).toEqual(input);

    const trayPath = path.join(resources, 'app/icon.png');
    if (expectedTray === 'false') {
      expect(fs.existsSync(trayPath)).toBe(false);
    } else {
      const png = fs.readFileSync(trayPath);
      expect(png.subarray(1, 4).toString()).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([256, 256]);
    }
  },
  120_000,
);

function generateShortcutsFile(dir: string): string {
  const shortcuts = [
    {
      key: 'MediaPlayPause',
      inputEvents: [
        {
          type: 'keyDown',
          keyCode: 'Space',
        },
      ],
    },
    {
      key: 'MediaNextTrack',
      inputEvents: [
        {
          type: 'keyDown',
          keyCode: 'Right',
        },
      ],
    },
  ];

  const filename = path.join(dir, 'shortcuts.json');
  fs.writeFileSync(filename, JSON.stringify(shortcuts));

  return filename;
}

describe('Web2Desk upgrade', { timeout: 300000 }, () => {
  test('CLI reports a failed upgrade for an empty directory', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'web2desk-'));
    try {
      const cli = path.resolve(__dirname, '../../../dist/cli/lib/cli.js');
      const result = spawnSync(
        process.execPath,
        [cli, '--upgrade', directory],
        {
          encoding: 'utf8',
        },
      );

      expect(result.stderr).toContain(
        'Could not find an existing Web2Desk app',
      );
      expect(result.stderr).toContain(directory);
      expect(result.status).toBe(1);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  test.each([
    { platform: 'darwin', arch: 'x64', noSandboxAfterUpgrade: true },
    {
      platform: 'linux',
      arch: 'arm64',
      userAgent: 'FIREFOX 60',
      noSandboxAfterUpgrade: false,
    },
    // Exhaustive integration testing here would be neat, but takes too long.
    // -> For now, only testing a subset of platforms/archs
    // { platform: 'darwin', arch: 'arm64' },
    // { platform: 'linux', arch: 'x64' },
    // { platform: 'linux', arch: 'armv7l' },
  ])(
    'can upgrade a Web2Desk app for platform/arch: %s',
    async ({ noSandboxAfterUpgrade, ...baseAppOptions }) => {
      const tempDirectory = getTempDir('integtestUpgrade1');
      const shortcuts = generateShortcutsFile(tempDirectory);
      const options: RawOptions = {
        electronVersion: '11.2.3',
        sourceMaps: true,
        globalShortcuts: shortcuts,
        noSandbox: true,
        out: tempDirectory,
        overwrite: true,
        targetUrl: TEST_TARGET_URL,
        ...baseAppOptions,
      };
      const appPath = await buildWeb2DeskApp(options);
      expect(appPath).not.toBeUndefined();
      await checkApp(appPath, options);

      const resources = path.join(appPath, 'resources', 'app');
      const legacyConfig = path.join(resources, 'nativefier.json');
      if (baseAppOptions.platform === 'linux') {
        fs.renameSync(path.join(resources, 'web2desk.json'), legacyConfig);
        fs.writeFileSync(
          path.join(resources, 'lib/main.js.map'),
          JSON.stringify({ version: 3, file: 'main.js' }),
        );
        fs.writeFileSync(path.join(resources, 'lib/custom.txt'), 'keep');
      }
      const upgradeOptions: RawOptions = {
        upgrade: appPath,
        overwrite: true,
        noSandbox: noSandboxAfterUpgrade ? undefined : false,
      };

      const upgradeAppPath = await buildWeb2DeskApp(upgradeOptions);
      options.electronVersion = DEFAULT_ELECTRON_VERSION;
      options.userAgent = baseAppOptions.userAgent;
      options.noSandbox = noSandboxAfterUpgrade;
      options.sourceMaps = false;
      expect(upgradeAppPath).not.toBeUndefined();
      await checkApp(upgradeAppPath, options);
      if (baseAppOptions.platform === 'linux') {
        expect(fs.existsSync(legacyConfig)).toBe(false);
        expect(
          fs.readFileSync(path.join(resources, 'lib/custom.txt'), 'utf8'),
        ).toBe('keep');
      }
    },
  );

  test.skipIf(process.platform !== 'win32')(
    'recovers Windows version metadata from the executable during an upgrade',
    async () => {
      const metadata = {
        appVersion: '1.2.3.4',
        buildVersion: '5.6.7.8',
        appCopyright: 'Web2Desk Integration Test',
      };
      const options: RawOptions = {
        ...metadata,
        arch: 'x64',
        electronVersion: '11.2.3',
        name: TEST_EXPECTED_NAME,
        out: getTempDir('integtestWinUpgrade'),
        platform: 'win32',
        targetUrl: TEST_TARGET_URL,
        win32metadata: { CompanyName: 'Web2Desk' },
      };
      const appPath = await buildWeb2DeskApp(options);
      const configPath = path.join(
        appPath,
        'resources',
        'app',
        'web2desk.json',
      );
      const config = parseJson<Web2DeskOptions>(
        fs.readFileSync(configPath, 'utf8'),
      );
      expect(config).toMatchObject({
        ...metadata,
        electronVersionUsed: options.electronVersion,
      });
      if (!config) throw new Error('Missing app config');
      delete config.appVersion;
      delete config.buildVersion;
      delete config.appCopyright;
      fs.writeFileSync(configPath, JSON.stringify(config));

      const upgradedAppPath = await buildWeb2DeskApp({
        upgrade: appPath,
        overwrite: true,
      });

      expect(upgradedAppPath).toBe(appPath);
      expect(
        parseJson<Web2DeskOptions>(fs.readFileSync(configPath, 'utf8')),
      ).toMatchObject({
        ...metadata,
        arch: options.arch,
        electronVersionUsed: DEFAULT_ELECTRON_VERSION,
        isUpgrade: true,
        name: TEST_EXPECTED_NAME,
        targetUrl: TEST_TARGET_URL,
      });
      const executableMetadata = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '[System.Diagnostics.FileVersionInfo]::GetVersionInfo($env:WEB2DESK_TEST_EXE) | Select-Object ProductVersion,FileVersion,LegalCopyright,CompanyName | ConvertTo-Json -Compress',
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            WEB2DESK_TEST_EXE: path.join(appPath, `${TEST_EXPECTED_NAME}.exe`),
          },
        },
      );
      expect(
        parseJson<Record<string, string>>(executableMetadata),
      ).toMatchObject({
        ProductVersion: metadata.appVersion,
        FileVersion: metadata.buildVersion,
        LegalCopyright: metadata.appCopyright,
        CompanyName: 'Web2Desk',
      });
    },
  );
});

describe('Browser version retrieval', () => {
  test('get chrome version with electron version', async () => {
    const chromeVersion = await getChromeVersionForElectronVersion('12.0.0');

    const majorVersion = parseInt(chromeVersion.split('.')[0]);
    expect(majorVersion).toBeGreaterThanOrEqual(89);
  });

  test('get latest firefox version', async () => {
    const firefoxVersion = await getLatestFirefoxVersion();

    const majorVersion = parseInt(firefoxVersion.split('.')[0]);
    expect(majorVersion).toBeGreaterThanOrEqual(88);
  });

  test('get latest safari version', async () => {
    const safariVersion = await getLatestSafariVersion();

    expect(safariVersion.majorVersion).toBeGreaterThanOrEqual(14);
  });
});
