import { getOptions, normalizePlatform } from './optionsMain';
import type { MockInstance } from 'vite-plus/test';
import * as asyncConfig from './asyncConfig';
import { inferPlatform } from '../infer/inferOs';
import { AppOptions, RawOptions } from '../../shared/lib/options/model';

let asyncConfigMock: MockInstance<typeof asyncConfig.asyncConfig>;
const mockedAsyncConfig: AppOptions = {
  web2desk: {
    accessibilityPrompt: false,
    alwaysOnTop: false,
    backgroundColor: undefined,
    basicAuthPassword: undefined,
    basicAuthUsername: undefined,
    blockExternalUrls: false,
    bookmarksMenu: undefined,
    bounce: false,
    browserwindowOptions: undefined,
    clearCache: false,
    counter: false,
    crashReporter: undefined,
    disableContextMenu: false,
    disableDevTools: false,
    disableGpu: false,
    disableOldBuildWarning: false,
    diskCacheSize: undefined,
    enableEs3Apis: false,
    fastQuit: true,
    fileDownloadOptions: undefined,
    flashPluginDir: undefined,
    fullScreen: false,
    globalShortcuts: undefined,
    height: undefined,
    hideWindowFrame: false,
    ignoreCertificate: false,
    ignoreGpuBlacklist: false,
    inject: [],
    insecure: false,
    internalUrls: undefined,
    maximize: false,
    maxHeight: undefined,
    minWidth: undefined,
    minHeight: undefined,
    maxWidth: undefined,
    web2deskVersion: '1.0.0',
    noSandbox: false,
    processEnvs: undefined,
    proxyRules: undefined,
    showMenuBar: false,
    singleInstance: false,
    strictInternalUrls: false,
    titleBarStyle: undefined,
    tray: 'false',
    userAgent: undefined,
    userAgentHonest: false,
    verbose: false,
    versionString: '1.0.0',
    width: undefined,
    widevine: false,
    x: undefined,
    y: undefined,
    zoom: 1,
  },
  packager: {
    arch: process.arch,
    dir: '',
    platform: process.platform,
    portable: false,
    targetUrl: '',
    upgrade: false,
  },
};

beforeAll(() => {
  asyncConfigMock = vi
    .spyOn(asyncConfig, 'asyncConfig')
    .mockResolvedValue(mockedAsyncConfig);
});

test('it should call the async config', async () => {
  const params: RawOptions = {
    targetUrl: 'https://example.com/',
    tray: 'false',
  };
  const result = await getOptions(params);
  expect(asyncConfigMock).toHaveBeenCalledWith(
    expect.objectContaining({
      packager: expect.anything() as AppOptions['packager'],
      web2desk: expect.anything() as AppOptions['web2desk'],
    }),
  );
  expect(result.packager.targetUrl).toEqual(params.targetUrl);
});

test('it should set the accessibility prompt option to true by default', async () => {
  const params: RawOptions = {
    targetUrl: 'https://example.com/',
    tray: 'false',
  };
  const result = await getOptions(params);
  expect(asyncConfigMock).toHaveBeenCalledWith(
    expect.objectContaining({
      web2desk: expect.objectContaining({
        accessibilityPrompt: true,
      }) as AppOptions['web2desk'],
    }),
  );
  expect(result.web2desk.accessibilityPrompt).toEqual(true);
});

test('Widevine selects a published CastLabs patch independently of the official default', async () => {
  const lookup = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (request) => {
      const url = new Request(request).url;
      if (
        url !==
        'https://github.com/castlabs/electron-releases/releases/tag/v45.5.0+wvcus'
      ) {
        return new Response(null, { status: 404 });
      }
      return new Response();
    });
  vi.stubEnv('ELECTRON_MIRROR', undefined);
  try {
    const { packager } = await getOptions({ widevine: true });
    expect(packager.electronVersion).toBe('45.5.0+wvcus');
    await expect(
      getOptions({ widevine: true, electronVersion: '45.8.1' }),
    ).rejects.toThrow('45.8.1+wvcus');
  } finally {
    vi.unstubAllEnvs();
    lookup.mockRestore();
  }
});

test.each([
  ['windows', 'ia32', 'win32'],
  ['linux', 'armv7l', 'linux'],
])(
  '32-bit %s targets require an explicit legacy runtime',
  async (platform, arch, normalizedPlatform) => {
    await expect(getOptions({ platform, arch })).rejects.toThrow(
      `has no official ${normalizedPlatform}-${arch} binary`,
    );
    const { packager } = await getOptions({
      platform,
      arch,
      electronVersion: '43.9.2',
    });
    expect(packager.electronVersion).toBe('43.9.2');
    expect(packager.arch).toBe(arch);
  },
);

test('Explicit target lists cannot silently omit 32-bit targets on Electron 44', async () => {
  await expect(
    getOptions({ platform: 'linux, darwin', arch: 'x64, armv7l' }),
  ).rejects.toThrow('has no official linux-armv7l binary');
  await expect(
    getOptions({ platform: 'all', arch: 'x64, ia32' }),
  ).rejects.toThrow('has no official win32-ia32 binary');
  const { packager } = await getOptions({ platform: 'linux', arch: 'all' });
  expect(packager.arch).toBe('all');
});

test.each([
  { platform: 'darwin', expectedPlatform: 'darwin' },
  { platform: 'mAc', expectedPlatform: 'darwin' },
  { platform: 'osx', expectedPlatform: 'darwin' },
  { platform: 'liNux', expectedPlatform: 'linux' },
  { platform: 'mas', expectedPlatform: 'mas' },
  { platform: 'WIN32', expectedPlatform: 'win32' },
  { platform: 'windows', expectedPlatform: 'win32' },
  {},
])('it should be able to normalize the platform %s', (platformOptions) => {
  if (!platformOptions.expectedPlatform) {
    platformOptions.expectedPlatform = inferPlatform();
  }
  expect(normalizePlatform(platformOptions.platform)).toBe(
    platformOptions.expectedPlatform,
  );
});
