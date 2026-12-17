import { dialog, BrowserWindow, HandlerDetails, WebContents } from 'electron';
import { WindowOptions } from '../../../cli/shared/lib/options/model';
import { linkIsInternal, openExternal, nativeTabsSupported } from './helpers';
import * as windowEvents from './windowEvents';
import {
  getDefaultWindowOptions,
  getWebsiteSecurityPreferences,
} from './windowHelpers';
import { showNavigationBlockedMessage } from './focusedWindow';

vi.mock('./helpers');
vi.mock('./windowHelpers');
vi.mock('./focusedWindow');

type WindowEventHandlers = {
  onNewWindow: (
    options: WindowOptions,
    details: Partial<HandlerDetails>,
  ) => ReturnType<Parameters<WebContents['setWindowOpenHandler']>[0]>;
  onWillNavigate: (
    options: {
      blockExternalUrls: boolean;
      internalUrls?: string | RegExp;
      targetUrl: string;
    },
    event: unknown,
    urlToGo: string,
  ) => Promise<void>;
  onWillPreventUnload: (event: unknown) => void;
};

const onNewWindow =
  windowEvents.onNewWindow as WindowEventHandlers['onNewWindow'];
const onWillNavigate =
  windowEvents.onWillNavigate as WindowEventHandlers['onWillNavigate'];
const onWillPreventUnload =
  windowEvents.onWillPreventUnload as WindowEventHandlers['onWillPreventUnload'];

describe('onNewWindow', () => {
  const originalURL = 'https://medium.com/';
  const internalURL = 'https://medium.com/topics/technology';
  const externalURL = 'https://www.wikipedia.org/wiki/Electron';
  const foregroundDisposition = 'foreground-tab';
  const backgroundDisposition = 'background-tab';
  const baseOptions = {
    autoHideMenuBar: true,
    blockExternalUrls: false,
    insecure: false,
    name: 'TEST_APP',
    targetUrl: originalURL,
    zoom: 1.0,
  } as WindowOptions;
  const mockShowNavigationBlockedMessage = vi.mocked(
    showNavigationBlockedMessage,
  );
  const mockGetTabOptions = vi.mocked(getDefaultWindowOptions);
  const mockGetSecurityPreferences = vi.mocked(getWebsiteSecurityPreferences);
  const mockLinkIsInternal = vi.mocked(linkIsInternal);
  const mockNativeTabsSupported = vi.mocked(nativeTabsSupported);
  const mockOpenExternal = vi.mocked(openExternal);
  const securityPreferences = { sandbox: true, contextIsolation: true };
  const tabOptions = {
    tabbingIdentifier: 'app-tabs',
    webPreferences: securityPreferences,
  };

  beforeEach(() => {
    mockShowNavigationBlockedMessage
      .mockReset()
      .mockResolvedValue({ response: 0, checkboxChecked: false });
    mockGetTabOptions.mockReset().mockReturnValue(tabOptions);
    mockGetSecurityPreferences.mockReset().mockReturnValue(securityPreferences);
    mockLinkIsInternal.mockReset().mockReturnValue(true);
    mockNativeTabsSupported.mockReset().mockReturnValue(false);
    mockOpenExternal.mockReset().mockResolvedValue(undefined);
  });

  afterAll(() => {
    mockShowNavigationBlockedMessage.mockRestore();
    mockGetTabOptions.mockRestore();
    mockGetSecurityPreferences.mockRestore();
    mockLinkIsInternal.mockRestore();
    mockNativeTabsSupported.mockRestore();
    mockOpenExternal.mockRestore();
  });

  test('internal urls should not be handled', () => {
    const result = onNewWindow(baseOptions, {
      url: internalURL,
    });

    expect(mockGetTabOptions).not.toHaveBeenCalled();
    expect(mockShowNavigationBlockedMessage).not.toHaveBeenCalled();
    expect(mockOpenExternal).not.toHaveBeenCalled();
    expect(result.action).toEqual('allow');
  });

  test('external urls should be opened externally', () => {
    mockLinkIsInternal.mockReturnValue(false);

    const result = onNewWindow(baseOptions, {
      url: externalURL,
    });

    expect(mockGetTabOptions).not.toHaveBeenCalled();
    expect(mockShowNavigationBlockedMessage).not.toHaveBeenCalled();
    expect(mockOpenExternal).toHaveBeenCalledTimes(1);
    expect(result.action).toEqual('deny');
  });

  test('external urls should be ignored if blockExternalUrls is true', () => {
    mockLinkIsInternal.mockReturnValue(false);
    const options = {
      ...baseOptions,
      blockExternalUrls: true,
    };
    const result = onNewWindow(options, {
      url: externalURL,
    });

    expect(mockGetTabOptions).not.toHaveBeenCalled();
    expect(mockShowNavigationBlockedMessage).toHaveBeenCalledTimes(1);
    expect(mockOpenExternal).not.toHaveBeenCalled();
    expect(result.action).toEqual('deny');
  });

  test('tab disposition should be ignored if tabs are not enabled', () => {
    const result = onNewWindow(baseOptions, {
      url: internalURL,
      disposition: foregroundDisposition,
    });

    expect(mockGetTabOptions).not.toHaveBeenCalled();
    expect(mockShowNavigationBlockedMessage).not.toHaveBeenCalled();
    expect(mockOpenExternal).not.toHaveBeenCalled();
    expect(result.action).toEqual('allow');
  });

  test('tab disposition should be ignored if url is external', () => {
    mockLinkIsInternal.mockReturnValue(false);

    const result = onNewWindow(baseOptions, {
      url: externalURL,
      disposition: foregroundDisposition,
    });

    expect(mockGetTabOptions).not.toHaveBeenCalled();
    expect(mockShowNavigationBlockedMessage).not.toHaveBeenCalled();
    expect(mockOpenExternal).toHaveBeenCalledTimes(1);
    expect(result.action).toEqual('deny');
  });

  test.each([foregroundDisposition, backgroundDisposition] as const)(
    'keeps the original renderer window for a native %s',
    (disposition) => {
      mockNativeTabsSupported.mockReturnValue(true);

      expect(
        onNewWindow(baseOptions, { url: internalURL, disposition }),
      ).toEqual({
        action: 'allow',
        outlivesOpener: true,
        overrideBrowserWindowOptions: tabOptions,
      });
    },
  );

  test('honors popup placement and app-specific renderer security', () => {
    mockNativeTabsSupported.mockReturnValue(true);
    const options = { ...baseOptions, noSandbox: true };
    const preferences = { ...securityPreferences, sandbox: false };
    mockGetSecurityPreferences.mockReturnValue(preferences);

    expect(
      onNewWindow(options, {
        url: internalURL,
        disposition: 'new-window',
        features: 'popup,width=430,height=570',
      }),
    ).toEqual({
      action: 'allow',
      overrideBrowserWindowOptions: { webPreferences: preferences },
    });
    expect(mockGetSecurityPreferences).toHaveBeenCalledWith(options);
    expect(mockGetTabOptions).not.toHaveBeenCalled();
  });

  test.each(['about:blank', 'about:blank#blocked', 'about:blank#other'])(
    'lets a renderer initialize %s in its original window',
    (url) => {
      mockNativeTabsSupported.mockReturnValue(true);

      expect(
        onNewWindow(baseOptions, { url, disposition: foregroundDisposition }),
      ).toEqual({
        action: 'allow',
        overrideBrowserWindowOptions: { webPreferences: securityPreferences },
      });
      expect(mockGetTabOptions).not.toHaveBeenCalled();
    },
  );
});

describe('onWillNavigate', () => {
  const originalURL = 'https://medium.com/';
  const internalURL = 'https://medium.com/topics/technology';
  const externalURL = 'https://www.wikipedia.org/wiki/Electron';

  const mockShowNavigationBlockedMessage = vi.mocked(
    showNavigationBlockedMessage,
  );
  const mockLinkIsInternal = vi.mocked(linkIsInternal);
  const mockOpenExternal = vi.mocked(openExternal);
  const preventDefault = vi.fn();

  beforeEach(() => {
    mockShowNavigationBlockedMessage
      .mockReset()
      .mockResolvedValue({ response: 0, checkboxChecked: false });
    mockLinkIsInternal.mockReset().mockReturnValue(false);
    mockOpenExternal.mockReset().mockResolvedValue(undefined);
    preventDefault.mockReset();
  });

  afterAll(() => {
    mockShowNavigationBlockedMessage.mockRestore();
    mockLinkIsInternal.mockRestore();
    mockOpenExternal.mockRestore();
  });

  test('internal urls should not be handled', async () => {
    mockLinkIsInternal.mockReturnValue(true);
    const options = {
      blockExternalUrls: false,
      targetUrl: originalURL,
    };
    const event = { preventDefault };
    await onWillNavigate(options, event, internalURL);

    expect(mockShowNavigationBlockedMessage).not.toHaveBeenCalled();
    expect(mockOpenExternal).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  test('external urls should be opened externally', async () => {
    const options = {
      blockExternalUrls: false,
      targetUrl: originalURL,
    };
    const event = { preventDefault };
    await onWillNavigate(options, event, externalURL);

    expect(mockShowNavigationBlockedMessage).not.toHaveBeenCalled();
    expect(mockOpenExternal).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });

  test('external urls should be blocked if blockExternalUrls is true', async () => {
    const options = {
      blockExternalUrls: true,
      targetUrl: originalURL,
    };
    const event = { preventDefault };
    await onWillNavigate(options, event, externalURL);

    expect(mockShowNavigationBlockedMessage).toHaveBeenCalledTimes(1);
    expect(mockOpenExternal).not.toHaveBeenCalled();
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });
});

describe('onWillPreventUnload', () => {
  const mockFromWebContents = vi
    .spyOn(BrowserWindow, 'fromWebContents')
    .mockImplementation(() => new BrowserWindow());
  const mockShowDialog = vi.spyOn(dialog, 'showMessageBoxSync');
  const preventDefault = vi.fn();

  beforeEach(() => {
    mockFromWebContents.mockReset();
    mockShowDialog.mockReset();
    preventDefault.mockReset();
  });

  afterAll(() => {
    mockFromWebContents.mockRestore();
    mockShowDialog.mockRestore();
  });

  test('with no sender', () => {
    const event = {};
    onWillPreventUnload(event);

    expect(mockFromWebContents).not.toHaveBeenCalled();
    expect(mockShowDialog).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  test('shows dialog and calls preventDefault on ok', () => {
    mockShowDialog.mockReturnValue(0);

    const event = { preventDefault, sender: {} };
    onWillPreventUnload(event);

    expect(mockFromWebContents).toHaveBeenCalledWith(event.sender);
    expect(mockShowDialog).toHaveBeenCalled();
    expect(preventDefault).toHaveBeenCalledWith();
  });

  test('shows dialog and does not call preventDefault on cancel', () => {
    mockShowDialog.mockReturnValue(1);

    const event = { preventDefault, sender: {} };
    onWillPreventUnload(event);

    expect(mockFromWebContents).toHaveBeenCalledWith(event.sender);
    expect(mockShowDialog).toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
