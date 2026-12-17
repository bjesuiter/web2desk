import {
  dialog,
  BrowserWindow,
  Event,
  WebContents,
  HandlerDetails,
} from 'electron';

import { linkIsInternal, nativeTabsSupported, openExternal } from './helpers';
import * as log from './loggingHelper';
import { setupWebsiteRendererFeatures } from './websiteRenderer';
import {
  getDefaultWindowOptions,
  getWebsiteSecurityPreferences,
  injectCSS,
  sendParamsOnDidFinishLoad,
  setProxyRules,
} from './windowHelpers';
import { showNavigationBlockedMessage } from './focusedWindow';
import { WindowOptions } from '../../../cli/shared/lib/options/model';

type NewWindowHandlerResult = ReturnType<
  Parameters<WebContents['setWindowOpenHandler']>[0]
>;

function shouldOpenInNativeTab({
  url,
  disposition,
}: Pick<HandlerDetails, 'url' | 'disposition'>): boolean {
  // A scripted window.open can have the same disposition as a tab gesture.
  // Use disposition for placement while keeping Chromium's original window.
  return (
    nativeTabsSupported() &&
    url.split('#')[0] !== 'about:blank' &&
    (disposition === 'foreground-tab' || disposition === 'background-tab')
  );
}

/** @internal Exported for unit tests. */
export function onNewWindow(
  options: WindowOptions,
  details: HandlerDetails,
): NewWindowHandlerResult {
  try {
    if (
      !linkIsInternal(
        options.targetUrl,
        details.url,
        options.internalUrls,
        options.strictInternalUrls,
        options.noSandbox,
      )
    ) {
      if (options.blockExternalUrls) {
        showNavigationBlockedMessage(
          `Navigation to external URL blocked by options: ${details.url}`,
        ).catch((err: unknown) => {
          log.error('showNavigationBlockedMessage', err);
        });
        return { action: 'deny' };
      } else {
        openExternal(details.url).catch((err: unknown) => {
          log.error('openExternal', err);
        });
        return { action: 'deny' };
      }
    }
    if (shouldOpenInNativeTab(details)) {
      return {
        action: 'allow',
        outlivesOpener: true,
        overrideBrowserWindowOptions: getDefaultWindowOptions(options),
      };
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        webPreferences: getWebsiteSecurityPreferences(options),
      },
    };
  } catch (err: unknown) {
    return { action: 'deny' };
  }
}

/** @internal Exported for unit tests. */
export function onWillNavigate(
  options: WindowOptions,
  event: Event,
  urlToGo: string,
): Promise<void> {
  log.debug('onWillNavigate', urlToGo);
  if (
    !linkIsInternal(
      options.targetUrl,
      urlToGo,
      options.internalUrls,
      options.strictInternalUrls,
      options.noSandbox,
    )
  ) {
    event.preventDefault();
    if (options.blockExternalUrls) {
      return new Promise((resolve) => {
        showNavigationBlockedMessage(
          `Navigation to external URL blocked by options: ${urlToGo}`,
        )
          .then(() => resolve())
          .catch((err: unknown) => {
            throw err;
          });
      });
    } else {
      return openExternal(urlToGo);
    }
  }
  return Promise.resolve(undefined);
}

/** @internal Exported for unit tests. */
export function onWillPreventUnload(
  event: Event & { sender?: WebContents },
): void {
  log.debug('onWillPreventUnload', event);

  const webContents = event.sender;
  if (!webContents) {
    return;
  }

  const browserWindow =
    BrowserWindow.fromWebContents(webContents) ??
    BrowserWindow.getFocusedWindow();
  if (browserWindow) {
    const choice = dialog.showMessageBoxSync(browserWindow, {
      type: 'question',
      buttons: ['Proceed', 'Stay'],
      message:
        'You may have unsaved changes, are you sure you want to proceed?',
      title: 'Changes you made may not be saved.',
      defaultId: 0,
      cancelId: 1,
    });
    if (choice === 0) {
      event.preventDefault();
    }
  }
}

export function setupWeb2DeskWindow(
  options: WindowOptions,
  window: BrowserWindow,
): void {
  if (options.browserwindowOptions?.webPreferences?.preload === undefined) {
    setupWebsiteRendererFeatures(window);
  }
  if (options.proxyRules) {
    setProxyRules(window, options.proxyRules);
  }

  injectCSS(window);

  setWebsiteNavigationHandler(options, window.webContents);
  setWebsiteWindowOpenHandler(options, window);
  window.webContents.on('will-prevent-unload', onWillPreventUnload);

  sendParamsOnDidFinishLoad(options, window);
}

function setWebsiteWindowOpenHandler(
  options: WindowOptions,
  window: BrowserWindow,
): void {
  window.webContents.setWindowOpenHandler((details) =>
    onNewWindow(options, details),
  );
  window.webContents.on('did-create-window', (child, details) => {
    if (shouldOpenInNativeTab(details)) {
      setupWeb2DeskWindow(options, child);
      window.addTabbedWindow(child);
      if (details.disposition === 'background-tab') {
        window.focus();
      }
    } else {
      setWebsiteNavigationHandler(options, child.webContents);
      setWebsiteWindowOpenHandler(options, child);
    }
  });
}

function setWebsiteNavigationHandler(
  options: WindowOptions,
  contents: WebContents,
): void {
  contents.on('will-navigate', (event: Event, url: string) => {
    onWillNavigate(options, event, url).catch((err) => {
      log.error('window.webContents.on.will-navigate ERROR', err);
      event.preventDefault();
    });
  });
  if (options.noSandbox === true) {
    contents.on('will-redirect', (event, url, _isInPlace, isMainFrame) => {
      if (
        (event.isMainFrame ?? isMainFrame) &&
        !linkIsInternal(
          options.targetUrl,
          event.url ?? url,
          options.internalUrls,
          options.strictInternalUrls,
          true,
        )
      ) {
        event.preventDefault();
      }
    });
  }
}
