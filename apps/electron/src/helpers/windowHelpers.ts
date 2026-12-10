import path from 'path';

import {
  dialog,
  BrowserWindow,
  BrowserWindowConstructorOptions,
  Event,
  MessageBoxReturnValue,
  WebPreferences,
  OnResponseStartedListenerDetails,
} from 'electron';

import {
  getCSSToInject,
  isOSX,
  linkIsInternal,
  nativeTabsSupported,
  openExternal,
} from './helpers';
import * as log from './loggingHelper';
import {
  TrayValue,
  WindowOptions,
} from '../../../cli/shared/lib/options/model';
import { randomUUID } from 'crypto';

const ZOOM_INTERVAL = 0.1;

export function adjustWindowZoom(adjustment: number): void {
  withFocusedWindow((focusedWindow: BrowserWindow) => {
    focusedWindow.webContents.zoomFactor =
      focusedWindow.webContents.zoomFactor + adjustment;
  });
}

export function showNavigationBlockedMessage(
  message: string,
): Promise<MessageBoxReturnValue> {
  return new Promise((resolve, reject) => {
    withFocusedWindow((focusedWindow) => {
      dialog
        .showMessageBox(focusedWindow, {
          message,
          type: 'error',
          title: 'Navigation blocked',
        })
        .then((result) => resolve(result))
        .catch((err) => {
          reject(err);
        });
    });
  });
}

export async function clearAppData(window: BrowserWindow): Promise<void> {
  const response = await dialog.showMessageBox(window, {
    type: 'warning',
    buttons: ['Yes', 'Cancel'],
    defaultId: 1,
    title: 'Clear cache confirmation',
    message:
      'This will clear all data (cookies, local storage etc) from this app. Are you sure you wish to proceed?',
  });

  if (response.response !== 0) {
    return;
  }
  await clearCache(window);
}

export async function clearCache(window: BrowserWindow): Promise<void> {
  const { session } = window.webContents;
  await session.clearStorageData();
  await session.clearCache();
}

export function createAboutBlankWindow(
  options: WindowOptions,
  setupWindow: (options: WindowOptions, window: BrowserWindow) => void,
  parent?: BrowserWindow,
): BrowserWindow | undefined {
  const window = createNewWindow(
    { ...options, show: false },
    setupWindow,
    'about:blank',
    nativeTabsSupported() ? undefined : parent,
  );
  window?.webContents.once('did-stop-loading', () => {
    if (window.webContents.getURL() === 'about:blank') {
      window.close();
    } else {
      window.show();
    }
  });
  return window;
}

export function createNewTab(
  options: WindowOptions,
  setupWindow: (options: WindowOptions, window: BrowserWindow) => void,
  url: string,
  foreground: boolean,
): BrowserWindow | undefined {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  log.debug('createNewTab', {
    url,
    foreground,
    focusedWindow,
  });
  return withFocusedWindow((focusedWindow) => {
    const newTab = createNewWindow(options, setupWindow, url);
    if (!newTab) {
      return;
    }
    log.debug('createNewTab.withFocusedWindow', { focusedWindow, newTab });
    focusedWindow.addTabbedWindow(newTab);
    if (!foreground) {
      focusedWindow.focus();
    }
    return newTab;
  });
}

export function createNewWindow(
  options: WindowOptions,
  setupWindow: (options: WindowOptions, window: BrowserWindow) => void,
  url: string,
  parent?: BrowserWindow,
): BrowserWindow | undefined {
  log.debug('createNewWindow', {
    url,
    parent,
  });
  if (!canLoadWebsiteURL(options, url)) {
    return;
  }
  const window = new BrowserWindow({
    parent: nativeTabsSupported() ? undefined : parent,
    ...getDefaultWindowOptions(options),
  });
  setupWindow(options, window);
  window.loadURL(url).catch((err) => log.error('window.loadURL ERROR', err));
  return window;
}

export function getCurrentURL(): string {
  return withFocusedWindow((focusedWindow) =>
    focusedWindow.webContents.getURL(),
  ) as unknown as string;
}

export function getWebsiteSecurityPreferences(
  options: WindowOptions,
): WebPreferences {
  const sandbox = options.noSandbox !== true;
  const { webSecurity, allowRunningInsecureContent } =
    options.browserwindowOptions?.webPreferences ?? {};
  const mixedContent =
    typeof allowRunningInsecureContent === 'boolean'
      ? allowRunningInsecureContent
      : undefined;
  return {
    sandbox,
    nodeIntegration: false,
    nodeIntegrationInSubFrames: false,
    nodeIntegrationInWorker: false,
    contextIsolation: true,
    webviewTag: false,
    webSecurity:
      !sandbox ||
      (typeof webSecurity === 'boolean' ? webSecurity : !options.insecure),
    allowRunningInsecureContent: sandbox ? mixedContent : false,
  };
}

export function getDefaultWindowOptions(
  options: WindowOptions,
): BrowserWindowConstructorOptions {
  const { webPreferences, ...browserwindowOptions } =
    options.browserwindowOptions ?? {};
  return {
    autoHideMenuBar: options.autoHideMenuBar,
    fullscreenable: true,
    tabbingIdentifier: nativeTabsSupported()
      ? (options.tabbingIdentifier ?? randomUUID())
      : undefined,
    title: options.name,
    ...browserwindowOptions,
    webPreferences: {
      javascript: true,
      preload: path.join(__dirname, 'preload.js'),
      plugins: true,
      zoomFactor: options.zoom,
      ...webPreferences,
      ...getWebsiteSecurityPreferences(options),
    },
  };
}

export function goBack(): void {
  log.debug('onGoBack');
  withFocusedWindow((focusedWindow) => {
    const { webContents } = focusedWindow;
    const { navigationHistory } = webContents;
    if (typeof navigationHistory?.goBack === 'function') {
      navigationHistory.goBack();
    } else {
      webContents.goBack();
    }
  });
}

export function goForward(): void {
  log.debug('onGoForward');
  withFocusedWindow((focusedWindow) => {
    const { webContents } = focusedWindow;
    const { navigationHistory } = webContents;
    if (typeof navigationHistory?.goForward === 'function') {
      navigationHistory.goForward();
    } else {
      webContents.goForward();
    }
  });
}

type WebsiteNavigationOptions = Pick<
  WindowOptions,
  | 'noSandbox'
  | 'targetUrl'
  | 'internalUrls'
  | 'strictInternalUrls'
  | 'blockExternalUrls'
>;

export function goToURL(
  url: string,
  options: WebsiteNavigationOptions,
): Promise<void> | undefined {
  if (canLoadWebsiteURL(options, url)) {
    return withFocusedWindow((focusedWindow) => focusedWindow.loadURL(url));
  }
}

function canLoadWebsiteURL(
  options: WebsiteNavigationOptions,
  url: string,
): boolean {
  if (
    options.noSandbox !== true ||
    linkIsInternal(
      options.targetUrl,
      url,
      options.internalUrls,
      options.strictInternalUrls,
      true,
    )
  ) {
    return true;
  }

  const action = options.blockExternalUrls
    ? showNavigationBlockedMessage(
        `Navigation to external URL blocked by options: ${url}`,
      )
    : openExternal(url);
  action.catch((error: unknown) =>
    log.error('Could not route external URL', error),
  );
  return false;
}

export function hideWindow(
  window: BrowserWindow,
  event: Event,
  fastQuit: boolean,
  tray: TrayValue,
): void {
  if (isOSX() && !fastQuit) {
    // this is called when exiting from clicking the cross button on the window
    event.preventDefault();
    window.hide();
  } else if (!fastQuit && tray !== 'false') {
    event.preventDefault();
    window.hide();
  }
  // will close the window on other platforms
}

export function injectCSS(browserWindow: BrowserWindow): void {
  const cssToInject = getCSSToInject();

  if (!cssToInject) {
    return;
  }

  browserWindow.webContents.on('did-navigate', () => {
    log.debug(
      'browserWindow.webContents.did-navigate',
      browserWindow.webContents.getURL(),
    );

    browserWindow.webContents
      .insertCSS(cssToInject)
      .catch((err: unknown) =>
        log.error('browserWindow.webContents.insertCSS', err),
      );

    // We must inject css early enough; so onResponseStarted is a good place.
    browserWindow.webContents.session.webRequest.onResponseStarted(
      { urls: ['<all_urls>'] },
      (details: OnResponseStartedListenerDetails): void => {
        log.debug('onResponseStarted', {
          resourceType: details.resourceType,
          url: details.url,
        });
        injectCSSIntoResponse(details, cssToInject).catch((err: unknown) => {
          log.error('injectCSSIntoResponse ERROR', err);
        });
      },
    );
  });
}

function injectCSSIntoResponse(
  details: OnResponseStartedListenerDetails,
  cssToInject: string,
): Promise<string | undefined> {
  const contentType =
    details.responseHeaders && 'content-type' in details.responseHeaders
      ? details.responseHeaders['content-type'][0]
      : undefined;

  log.debug('injectCSSIntoResponse', { details, cssToInject, contentType });

  // We go with a denylist rather than a whitelist (e.g. only text/html)
  // to avoid "whoops I didn't think this should have been CSS-injected" cases
  const nonInjectableContentTypes = [
    /application\/.*/,
    /font\/.*/,
    /image\/.*/,
  ];
  const nonInjectableResourceTypes = ['image', 'script', 'stylesheet', 'xhr'];

  if (
    (contentType &&
      nonInjectableContentTypes.filter((x) => {
        const matches = x.exec(contentType);
        return matches && matches?.length > 0;
      })?.length > 0) ||
    nonInjectableResourceTypes.includes(details.resourceType) ||
    !details.webContents
  ) {
    log.debug(
      `Skipping CSS injection for:\n${details.url}\nwith resourceType ${
        details.resourceType
      } and content-type ${contentType as string}`,
    );
    return Promise.resolve(undefined);
  }

  log.debug(
    `Injecting CSS for:\n${details.url}\nwith resourceType ${
      details.resourceType
    } and content-type ${contentType as string}`,
  );
  return details.webContents.insertCSS(cssToInject);
}

export function sendParamsOnDidFinishLoad(
  options: WindowOptions,
  window: BrowserWindow,
): void {
  window.webContents.on('did-finish-load', () => {
    log.debug(
      'sendParamsOnDidFinishLoad.window.webContents.did-finish-load',
      window.webContents.getURL(),
    );
    // In children windows too: Restore pinch-to-zoom, disabled by default in recent Electron.
    // See https://github.com/nativefier/nativefier/issues/379#issuecomment-598612128
    // and https://github.com/electron/electron/pull/12679
    window.webContents
      .setVisualZoomLevelLimits(1, 3)
      .catch((err) => log.error('webContents.setVisualZoomLevelLimits', err));

    window.webContents.send('params', JSON.stringify(options));
  });
}

export function setProxyRules(
  window: BrowserWindow,
  proxyRules?: string,
): void {
  window.webContents.session
    .setProxy({
      proxyRules,
      pacScript: '',
      proxyBypassRules: '',
    })
    .catch((err) => log.error('session.setProxy ERROR', err));
}

export function withFocusedWindow<T>(
  block: (window: BrowserWindow) => T,
): T | undefined {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  if (focusedWindow) {
    return block(focusedWindow);
  }

  return undefined;
}

export function zoomOut(): void {
  log.debug('zoomOut');
  adjustWindowZoom(-ZOOM_INTERVAL);
}

export function zoomReset(options: { zoom?: number }): void {
  log.debug('zoomReset');
  withFocusedWindow((focusedWindow) => {
    focusedWindow.webContents.zoomFactor = options.zoom ?? 1.0;
  });
}

export function zoomIn(): void {
  log.debug('zoomIn');
  adjustWindowZoom(ZOOM_INTERVAL);
}
