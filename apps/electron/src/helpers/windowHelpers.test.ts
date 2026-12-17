import { dialog, BrowserWindow, Session } from 'electron';
import type { MockInstance } from 'vite-plus/test';
import { WindowOptions } from '../../../cli/shared/lib/options/model';

vi.mock('./helpers');
import { getCSSToInject, linkIsInternal, openExternal } from './helpers';
vi.mock('./windowEvents');
import {
  clearAppData,
  createNewTab,
  getDefaultWindowOptions,
  injectCSS,
} from './windowHelpers';

describe('website renderer preferences', () => {
  const options: WindowOptions = {
    autoHideMenuBar: true,
    blockExternalUrls: false,
    insecure: false,
    name: 'Test App',
    targetUrl: 'https://example.com/',
    zoom: 1,
  };

  test.each([undefined, false, true])(
    'honors app sandbox policy %s and retains compatible window overrides',
    (noSandbox) => {
      expect(
        getDefaultWindowOptions({
          ...options,
          noSandbox,
          browserwindowOptions: {
            width: 900,
            webPreferences: {
              sandbox: noSandbox === true,
              nodeIntegration: true,
              nodeIntegrationInSubFrames: true,
              nodeIntegrationInWorker: true,
              contextIsolation: false,
              webviewTag: true,
              defaultFontFamily: { standard: 'serif' },
            },
          },
        }),
      ).toMatchObject({
        width: 900,
        webPreferences: {
          sandbox: noSandbox !== true,
          nodeIntegration: false,
          nodeIntegrationInSubFrames: false,
          nodeIntegrationInWorker: false,
          contextIsolation: true,
          webSecurity: true,
          webviewTag: false,
          defaultFontFamily: { standard: 'serif' },
        },
      });
    },
  );

  test('keeps web security active for the app-level sandbox opt-out', () => {
    expect(
      getDefaultWindowOptions({
        ...options,
        noSandbox: true,
        insecure: true,
        browserwindowOptions: {
          webPreferences: {
            webSecurity: false,
            allowRunningInsecureContent: true,
          },
        },
      }).webPreferences,
    ).toMatchObject({ webSecurity: true, allowRunningInsecureContent: false });
  });
});

describe('clearAppData', () => {
  let window: BrowserWindow;
  let mockClearCache: MockInstance<Session['clearCache']>;
  let mockClearStorageData: MockInstance<Session['clearStorageData']>;
  const mockShowDialog = vi.spyOn(dialog, 'showMessageBox');

  beforeEach(() => {
    window = new BrowserWindow();
    mockClearCache = vi.spyOn(window.webContents.session, 'clearCache');
    mockClearStorageData = vi.spyOn(
      window.webContents.session,
      'clearStorageData',
    );
    mockShowDialog.mockReset();
  });

  afterAll(() => {
    mockClearCache.mockRestore();
    mockClearStorageData.mockRestore();
    mockShowDialog.mockRestore();
  });

  test('will not clear app data if dialog canceled', async () => {
    mockShowDialog.mockResolvedValue({ response: 1, checkboxChecked: false });

    await clearAppData(window);

    expect(mockShowDialog).toHaveBeenCalledTimes(1);
    expect(mockClearCache).not.toHaveBeenCalled();
    expect(mockClearStorageData).not.toHaveBeenCalled();
  });

  test('will clear app data if ok is clicked', async () => {
    mockShowDialog.mockResolvedValue({ response: 0, checkboxChecked: false });

    await clearAppData(window);

    expect(mockShowDialog).toHaveBeenCalledTimes(1);
    expect(mockClearCache).toHaveBeenCalledTimes(1);
    expect(mockClearStorageData).toHaveBeenCalledTimes(1);
  });
});

describe('createNewTab', () => {
  // const window = new BrowserWindow();
  const options: WindowOptions = {
    autoHideMenuBar: true,
    blockExternalUrls: false,
    insecure: false,
    name: 'Test App',
    targetUrl: 'https://github.com/bjesuiter/web2desk/issues',
    zoom: 1.0,
  };
  const setupWindow = vi.fn();
  const url = 'https://github.com/bjesuiter/web2desk';
  const mockAddTabbedWindow = vi.spyOn(
    BrowserWindow.prototype,
    'addTabbedWindow',
  );
  const mockFocus = vi.spyOn(BrowserWindow.prototype, 'focus');
  const mockLoadURL = vi.spyOn(BrowserWindow.prototype, 'loadURL');

  test('creates new foreground tab', () => {
    const foreground = true;

    const tab = createNewTab(options, setupWindow, url, foreground);

    expect(mockAddTabbedWindow).toHaveBeenCalledWith(tab);
    expect(setupWindow).toHaveBeenCalledWith(options, tab);
    expect(mockLoadURL).toHaveBeenCalledWith(url);
    expect(mockFocus).not.toHaveBeenCalled();
  });

  test('creates new background tab', () => {
    const foreground = false;

    const tab = createNewTab(
      options,
      setupWindow,
      url,
      foreground,
      // window
    );

    expect(mockAddTabbedWindow).toHaveBeenCalledWith(tab);
    expect(setupWindow).toHaveBeenCalledWith(options, tab);
    expect(mockLoadURL).toHaveBeenCalledWith(url);
    expect(mockFocus).toHaveBeenCalledTimes(1);
  });

  test('routes an external tab URL to the browser for a sandbox opt-out', () => {
    const externalURL = 'https://example.com/';
    vi.mocked(linkIsInternal).mockReturnValueOnce(false);
    vi.mocked(openExternal).mockResolvedValueOnce(undefined);
    const configure = vi.fn();
    expect(
      createNewTab(
        { ...options, noSandbox: true },
        configure,
        externalURL,
        true,
      ),
    ).toBeUndefined();
    expect(configure).not.toHaveBeenCalled();
    expect(openExternal).toHaveBeenCalledWith(externalURL);
  });
});

describe('injectCSS', { timeout: 10000 }, () => {
  const mockGetCSSToInject = vi.mocked(getCSSToInject);

  const css = 'body { color: white; }';
  let responseHeaders: Record<string, string[]>;

  beforeEach(() => {
    mockGetCSSToInject.mockReset().mockReturnValue('');
    responseHeaders = { 'x-header': ['value'], 'content-type': ['test/other'] };
  });

  afterAll(() => {
    mockGetCSSToInject.mockRestore();
  });

  test('will not inject if getCSSToInject is empty', () => {
    const window = new BrowserWindow();
    const mockWebContentsInsertCSS = vi
      .spyOn(window.webContents, 'insertCSS')
      .mockResolvedValue('');
    vi.spyOn(window.webContents, 'getURL').mockReturnValue(
      'https://example.com',
    );

    injectCSS(window);

    expect(mockGetCSSToInject).toHaveBeenCalled();
    expect(mockWebContentsInsertCSS).not.toHaveBeenCalled();
  });

  test('will inject on did-navigate + onResponseStarted', () => {
    mockGetCSSToInject.mockReturnValue(css);
    const window = new BrowserWindow();
    const mockWebContentsInsertCSS = vi
      .spyOn(window.webContents, 'insertCSS')
      .mockResolvedValue('');
    vi.spyOn(window.webContents, 'getURL').mockReturnValue(
      'https://example.com',
    );

    injectCSS(window);

    expect(mockGetCSSToInject).toHaveBeenCalled();

    window.webContents.emit('did-navigate');
    // @ts-expect-error this function doesn't exist in the actual electron version, but will in our mock
    // oxlint-disable-next-line typescript/no-unsafe-call
    window.webContents.session.webRequest.send('onResponseStarted', {
      responseHeaders,
      webContents: window.webContents,
    });

    expect(mockWebContentsInsertCSS).toHaveBeenCalledWith(css);
  });

  test.each(['application/json', 'font/woff2', 'image/png'])(
    'will not inject for content-type %s',
    (contentType: string) => {
      mockGetCSSToInject.mockReturnValue(css);
      const window = new BrowserWindow();
      const mockWebContentsInsertCSS = vi
        .spyOn(window.webContents, 'insertCSS')
        .mockResolvedValue('');
      vi.spyOn(window.webContents, 'getURL').mockReturnValue(
        'https://example.com',
      );

      responseHeaders['content-type'] = [contentType];

      injectCSS(window);

      expect(mockGetCSSToInject).toHaveBeenCalled();

      expect(window.webContents.emit('did-navigate')).toBe(true);
      mockWebContentsInsertCSS.mockClear();
      // @ts-expect-error this function doesn't exist in the actual electron version, but will in our mock
      // oxlint-disable-next-line typescript/no-unsafe-call
      window.webContents.session.webRequest.send('onResponseStarted', {
        responseHeaders,
        webContents: window.webContents,
        url: `test-${contentType}`,
      });
      // insertCSS will still run once for the did-navigate
      expect(mockWebContentsInsertCSS).not.toHaveBeenCalled();
    },
  );

  test.each(['text/html'])(
    'will inject for content-type %s',
    (contentType: string) => {
      mockGetCSSToInject.mockReturnValue(css);
      const window = new BrowserWindow();
      const mockWebContentsInsertCSS = vi
        .spyOn(window.webContents, 'insertCSS')
        .mockResolvedValue('');
      vi.spyOn(window.webContents, 'getURL').mockReturnValue(
        'https://example.com',
      );

      responseHeaders['content-type'] = [contentType];

      injectCSS(window);

      expect(mockGetCSSToInject).toHaveBeenCalled();

      window.webContents.emit('did-navigate');
      mockWebContentsInsertCSS.mockClear();
      // @ts-expect-error this function doesn't exist in the actual electron version, but will in our mock
      // oxlint-disable-next-line typescript/no-unsafe-call
      window.webContents.session.webRequest.send('onResponseStarted', {
        responseHeaders,
        webContents: window.webContents,
        url: `test-${contentType}`,
      });

      expect(mockWebContentsInsertCSS).toHaveBeenCalledTimes(1);
    },
  );

  test.each(['image', 'script', 'stylesheet', 'xhr'])(
    'will not inject for resource type %s',
    (resourceType: string) => {
      mockGetCSSToInject.mockReturnValue(css);
      const window = new BrowserWindow();
      const mockWebContentsInsertCSS = vi
        .spyOn(window.webContents, 'insertCSS')
        .mockResolvedValue('');
      vi.spyOn(window.webContents, 'getURL').mockReturnValue(
        'https://example.com',
      );

      injectCSS(window);

      expect(mockGetCSSToInject).toHaveBeenCalled();

      window.webContents.emit('did-navigate');
      mockWebContentsInsertCSS.mockClear();
      // @ts-expect-error this function doesn't exist in the actual electron version, but will in our mock
      // oxlint-disable-next-line typescript/no-unsafe-call
      window.webContents.session.webRequest.send('onResponseStarted', {
        responseHeaders,
        webContents: window.webContents,
        resourceType,
        url: `test-${resourceType}`,
      });
      // insertCSS will still run once for the did-navigate
      expect(mockWebContentsInsertCSS).not.toHaveBeenCalled();
    },
  );

  test.each(['html', 'other'])(
    'will inject for resource type %s',
    (resourceType: string) => {
      mockGetCSSToInject.mockReturnValue(css);
      const window = new BrowserWindow();
      const mockWebContentsInsertCSS = vi
        .spyOn(window.webContents, 'insertCSS')
        .mockResolvedValue('');
      vi.spyOn(window.webContents, 'getURL').mockReturnValue(
        'https://example.com',
      );

      injectCSS(window);

      expect(mockGetCSSToInject).toHaveBeenCalled();

      window.webContents.emit('did-navigate');
      mockWebContentsInsertCSS.mockClear();
      // @ts-expect-error this function doesn't exist in the actual electron version, but will in our mock
      // oxlint-disable-next-line typescript/no-unsafe-call
      window.webContents.session.webRequest.send('onResponseStarted', {
        responseHeaders,
        webContents: window.webContents,
        resourceType,
        url: `test-${resourceType}`,
      });
      expect(mockWebContentsInsertCSS).toHaveBeenCalledTimes(1);
    },
  );
});
