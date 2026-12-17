import { AppOptions } from '../../../shared/lib/options/model';
import { processOptions } from './fields';
describe('fields', () => {
  let options: AppOptions;

  beforeEach(() => {
    options = {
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
  });

  test('fully-defined async options are returned as-is', async () => {
    options.packager.icon = '/my/icon.png';
    options.packager.name = 'my beautiful app ';
    options.packager.platform = 'darwin';
    options.web2desk.userAgent = 'random user agent';
    await processOptions(options);

    expect(options.packager.icon).toEqual('/my/icon.png');
    expect(options.packager.name).toEqual('my beautiful app');
    expect(options.web2desk.userAgent).toEqual('random user agent');
  });

  test('keeps spaces in a saved Linux app name during upgrades', async () => {
    options.packager.name = 'bgf center';
    options.packager.platform = 'linux';
    options.packager.upgrade = true;
    options.packager.icon = '/my/icon.png';
    await processOptions(options);
    expect(options.packager.name).toBe('bgf center');
  });

  test('name has spaces stripped in linux', async () => {
    options.packager.name = 'my beautiful app ';
    options.packager.platform = 'linux';
    await processOptions(options);

    expect(options.packager.name).toEqual('mybeautifulapp');
  });

  test('user agent is ignored if not provided', async () => {
    await processOptions(options);

    expect(options.web2desk.userAgent).toBeUndefined();
  });

  test('user agent short code is populated', async () => {
    options.web2desk.userAgent = 'edge';
    await processOptions(options);

    expect(options.web2desk.userAgent).not.toBe('edge');
  });
});
