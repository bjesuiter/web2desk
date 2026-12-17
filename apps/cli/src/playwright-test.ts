import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import * as fs from 'fs';
import * as path from 'path';

import { Shell } from 'electron';
import {
  _electron,
  ConsoleMessage,
  ElectronApplication,
  Page,
} from 'playwright';

import { getTempDir } from './helpers/helpers';
import { Web2DeskOptions } from '../shared/lib/options/model';

const INJECT_DIR = path.join(__dirname, '..', 'app', 'inject');

const log = console;

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

/**
 * Debugging this? Run your playwright tests in debug mode:
 * DEBUG='pw:browser*' vp run test:playwright
 */
describe('Application launch', () => {
  let app: ElectronApplication;
  let appClosed = true;
  let fixtureUrl: string;

  const appMainJSPath = path.join(__dirname, '..', 'app', 'lib', 'main.js');
  const INTERNAL_LINK_SELECTOR = '#internal-test-link';
  const EXTERNAL_LINK_SELECTOR = '#external-test-link';
  const INTERNAL_PATH = '/internal-test';
  const POPUP_CALLBACK_PATH = '/popup-callback';
  const AUTH_PATH = '/basic-auth';
  const AUTH_HEADER = `Basic ${Buffer.from('user:pass').toString('base64')}`;
  const EXTERNAL_URL = 'https://www.iana.org/domains/example';
  const fixtureServer = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (request.url === AUTH_PATH) {
      const { authorization } = request.headers;
      if (!authorization) {
        response.writeHead(401, {
          'WWW-Authenticate': 'Basic realm="Web2Desk"',
        });
        response.end('Authentication required');
        return;
      }

      const authenticated = authorization === AUTH_HEADER;
      response.statusCode = authenticated ? 200 : 403;
      response.end(
        `<!doctype html><p id="auth-result">${authenticated ? 'Success' : 'Failure'}</p>`,
      );
      return;
    }
    if (request.url === POPUP_CALLBACK_PATH) {
      response.end(`<!doctype html><script>
        window.opener?.postMessage('popup callback', location.origin);
      </script>`);
      return;
    }

    response.end(`<!doctype html>
      <title>Web2Desk test page</title>
      <a id="${INTERNAL_LINK_SELECTOR.slice(1)}" href="${INTERNAL_PATH}">internal</a>
      <a id="${EXTERNAL_LINK_SELECTOR.slice(1)}" href="${EXTERNAL_URL}">external</a>`);
  });

  const logFileDir = getTempDir('playwright');

  const peekabooSocket = process.env.WEB2DESK_PEEKABOO_SOCKET ?? '';
  const nativeShortcutTest =
    process.platform === 'darwin' && peekabooSocket ? test : test.skip;
  const runCommand = promisify(execFile);

  // The VM has its own desktop. Target the Electron process in that session.
  async function pressNativeShortcut(page: Page, chord: string): Promise<void> {
    const pid = String(app.process().pid);
    const window = await app.browserWindow(page);
    try {
      await window.evaluate((browserWindow: { focus(): void }) =>
        browserWindow.focus(),
      );
      await app.evaluate(({ app }) => app.focus({ steal: true }));
    } finally {
      await window.dispose();
    }
    const executable = await app.evaluate(({ app }) => app.getPath('exe'));
    const bundle = path.resolve(path.dirname(executable), '..', '..');
    await runCommand('/usr/bin/open', ['-a', bundle], { timeout: 5000 });
    await expect
      .poll(
        async () => {
          const { stdout } = await runCommand(
            'peekaboo',
            [
              'window',
              'list',
              '--pid',
              pid,
              '--bridge-socket',
              peekabooSocket,
              '--json',
            ],
            { timeout: 5000 },
          );
          const { data } = JSON.parse(stdout) as {
            data: {
              windows: Array<{
                is_frontmost: boolean;
                is_key: boolean;
                is_on_screen: boolean;
              }>;
            };
          };
          return data.windows.some(
            (candidate) =>
              candidate.is_frontmost &&
              candidate.is_key &&
              candidate.is_on_screen,
          );
        },
        { timeout: 5000 },
      )
      .toBe(true);
    await runCommand(
      'peekaboo',
      [
        'press',
        chord,
        '--foreground',
        '--no-auto-focus',
        '--bridge-socket',
        peekabooSocket,
      ],
      { timeout: 10000 },
    );
  }

  const spawnApp = async (
    playwrightConfig: Web2DeskOptions = { targetUrl: fixtureUrl },
    awaitFirstWindow = true,
  ): Promise<Page | undefined> => {
    const consoleListener = (consoleMessage: ConsoleMessage): void => {
      const consoleMethods: Record<string, (...args: unknown[]) => unknown> = {
        debug: log.debug.bind(console),
        error: log.error.bind(console),
        info: log.info.bind(console),
        log: log.log.bind(console),
        trace: log.trace.bind(console),
        warn: log.warn.bind(console),
      };
      Promise.all(consoleMessage.args().map((x) => x.jsonValue()))
        .then((args) => {
          if (consoleMessage.type() in consoleMethods) {
            consoleMethods[consoleMessage.type()]('window.console', args);
          } else {
            log.log('window.console', args);
          }
        })
        .catch(() => log.log('window.console', consoleMessage));
    };
    const isLinux = process.platform === 'linux';
    const profile = `--user-data-dir=${getTempDir('playwright-profile')}`;
    app = await _electron.launch({
      // On Linux the tests use the unprivileged user-namespace sandbox.
      args: isLinux
        ? ['--disable-setuid-sandbox', profile, appMainJSPath]
        : [profile, appMainJSPath],
      env: {
        LOG_FILE_DIR: logFileDir,
        PLAYWRIGHT_TEST: '1',
        PLAYWRIGHT_CONFIG: JSON.stringify({
          ...playwrightConfig,
          // disableGpu and process.env.DISPLAY forwarding solve the following errors on Linux:
          // pw:browser [pid=286188][err] [286188:0724/102939.938248:ERROR:ozone_platform_x11.cc(248)] Missing X server or $DISPLAY +77ms
          // pw:browser [pid=286188][err] [286188:0724/102939.938299:ERROR:env.cc(225)] The platform failed to initialize.  Exiting. +2ms
          disableGpu: isLinux ? true : undefined,
          processEnvs:
            isLinux && process.env.DISPLAY
              ? JSON.stringify({ DISPLAY: process.env.DISPLAY })
              : undefined,
        }),
        USE_LOG_FILE: '1',
        VERBOSE: '1',
      },
      timeout: 60000,
    });
    app.on('window', (page: Page) => {
      page.on('console', consoleListener);
    });
    app.on('close', () => (appClosed = true));
    appClosed = false;
    if (!awaitFirstWindow) {
      return undefined;
    }
    const window = await app.firstWindow();
    if (playwrightConfig.targetUrl === fixtureUrl) {
      await window.waitForURL(fixtureUrl, { waitUntil: 'domcontentloaded' });
      return window;
    }
    // Wait for our initial page to finish loading, otherwise some tests will break
    let waited = 0;
    while (
      window.url() === 'about:blank' &&
      playwrightConfig.targetUrl !== 'about:blank' &&
      waited < 2000
    ) {
      waited += 100;
      await sleep(100);
    }
    return window;
  };

  beforeAll(async () => {
    fixtureServer.listen(0, '127.0.0.1');
    await once(fixtureServer, 'listening');
    const address = fixtureServer.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected the Playwright fixture to listen on TCP');
    }
    fixtureUrl = `http://127.0.0.1:${address.port}/`;
  });

  afterAll(async () => {
    await fixtureServer[Symbol.asyncDispose]();
  });

  beforeEach(() => {
    nukeInjects();
    nukeLogs(logFileDir);
  });

  afterEach(async () => {
    if (app && !appClosed) {
      await app.close();
    }
    if (process.env.DEBUG) {
      showLogs(logFileDir);
    }
  });

  test('shows an initial window', async () => {
    const mainWindow = (await spawnApp()) as Page;
    await mainWindow.waitForLoadState('domcontentloaded');
    expect(app.windows()).toHaveLength(1);
    expect(await mainWindow.title()).toBe('Web2Desk test page');
  });

  test('can inject some CSS', async () => {
    const fuschia = 'rgb(255, 0, 255)';
    createInject(
      'inject.css',
      `* { background-color: ${fuschia} !important; }`,
    );
    const mainWindow = (await spawnApp()) as Page;
    await mainWindow.waitForLoadState('domcontentloaded');
    const bodyStyle = await mainWindow.$eval('body', (el) =>
      window.getComputedStyle(el),
    );
    expect(bodyStyle.backgroundColor).toBe(fuschia);

    await mainWindow.click(INTERNAL_LINK_SELECTOR);
    await mainWindow.waitForURL(new URL(INTERNAL_PATH, fixtureUrl).href, {
      waitUntil: 'domcontentloaded',
    });
    const bodyStylePostNavigate = await mainWindow.$eval('body', (el) =>
      window.getComputedStyle(el),
    );
    expect(bodyStylePostNavigate.backgroundColor).toBe(fuschia);
  });

  test('can inject some JS', async () => {
    const alertMsg = 'hello world from inject';
    createInject(
      'inject.js',
      `setTimeout(() => {alert("${alertMsg}"); }, 5000);`, // Buy ourselves 5 seconds to get the dialog handler setup
    );
    const mainWindow = (await spawnApp()) as Page;
    const dialog = await mainWindow.waitForEvent('dialog');
    await dialog.dismiss();
    expect(dialog.message()).toBe(alertMsg);
  });

  test('can open internal links', async () => {
    const mainWindow = (await spawnApp()) as Page;
    await mainWindow.click(INTERNAL_LINK_SELECTOR);
    await mainWindow.waitForURL(new URL(INTERNAL_PATH, fixtureUrl).href, {
      waitUntil: 'domcontentloaded',
    });
    expect(app.windows()).toHaveLength(1);
  });

  test.each([false, true])(
    'can receive the callback from a popup (blank startup: %s)',
    async (startBlank) => {
      const mainWindow = (await spawnApp()) as Page;
      const callbackUrl = new URL(POPUP_CALLBACK_PATH, fixtureUrl).href;
      const hasOpener = await mainWindow.evaluate(
        ({ callbackUrl, startBlank }) =>
          new Promise<boolean>((resolve) => {
            const popup = startBlank
              ? window.open('', 'test-popup')
              : window.open(callbackUrl, 'test-popup', 'popup,width=430');
            if (!popup) {
              resolve(false);
              return;
            }
            const timeout = setTimeout(() => resolve(false), 5000);
            window.addEventListener('message', (event) => {
              if (
                event.origin === location.origin &&
                event.source === popup &&
                event.data === 'popup callback'
              ) {
                clearTimeout(timeout);
                popup.close();
                resolve(true);
              }
            });
            if (startBlank) {
              popup.document.title = 'Starting';
              popup.location.href = callbackUrl;
            }
          }),
        { callbackUrl, startBlank },
      );
      expect(hasOpener).toBe(true);
    },
  );

  test('tries to open external links', async () => {
    const mainWindow = (await spawnApp()) as Page;

    // Install the mock first
    await app.evaluate(({ shell }: { shell: Shell }) => {
      // @ts-expect-error injecting into shell so that this promise
      // can be accessed outside of this anonymous function's scope
      // Not my favorite thing to do, but I could not find another way
      process.openExternalPromise = new Promise((resolve) => {
        shell.openExternal = async (url: string): Promise<void> => {
          resolve(url);
          return Promise.resolve();
        };
      });
    });

    // Click, but don't await it - Playwright waits for stuff that does not happen when Electron does openExternal.
    mainWindow.click(EXTERNAL_LINK_SELECTOR).catch((err: unknown) => {
      expect(err).toBeUndefined();
    });

    // Go pull out our value returned by our hacky global promise
    const openExternalUrl = await app.evaluate('process.openExternalPromise');
    expect(openExternalUrl).toBe(EXTERNAL_URL);
    expect(mainWindow.url()).toBe(fixtureUrl);
  });

  nativeShortcutTest('keyboard shortcuts: zoom', async () => {
    // Reset must restore the app's configured zoom.
    const defaultZoom = 1.35;
    const mainWindow = (await spawnApp({
      targetUrl: fixtureUrl,
      zoom: defaultZoom,
    })) as Page;

    const initialScale = await mainWindow.evaluate(
      () => window.devicePixelRatio,
    );
    const waitForZoom = (
      zoom: number,
    ): Promise<import('playwright').JSHandle<boolean>> =>
      mainWindow.waitForFunction(
        ({ initialScale, zoom }) =>
          Math.abs(window.devicePixelRatio / initialScale - zoom) < 0.01,
        { initialScale, zoom },
        { timeout: 5000 },
      );

    await pressNativeShortcut(mainWindow, 'cmd+=');
    await waitForZoom(1.45 / defaultZoom);

    await pressNativeShortcut(mainWindow, 'cmd+0');
    await waitForZoom(1);

    await pressNativeShortcut(mainWindow, 'cmd+-');
    await waitForZoom(1.25 / defaultZoom);
  });

  nativeShortcutTest('keyboard shortcuts: back and forward', async () => {
    const mainWindow = (await spawnApp()) as Page;
    const internalUrl = new URL(INTERNAL_PATH, fixtureUrl).href;
    await mainWindow.locator(INTERNAL_LINK_SELECTOR).click();
    await mainWindow.waitForURL(internalUrl, { timeout: 5000 });

    await pressNativeShortcut(mainWindow, 'cmd+left');
    await mainWindow.waitForURL(fixtureUrl, { timeout: 5000 });

    await pressNativeShortcut(mainWindow, 'cmd+right');
    await mainWindow.waitForURL(internalUrl, { timeout: 5000 });
  });

  test('no errors thrown in console', async () => {
    await spawnApp({ targetUrl: fixtureUrl }, false);
    const mainWindow = await app.firstWindow();
    mainWindow.addListener('console', (consoleMessage: ConsoleMessage) => {
      try {
        expect(consoleMessage.type()).not.toBe('error');
      } catch {
        // Do it this way so we'll see the whole message, not just
        // expect('error').not.toBe('error')
        // which isn't particularly useful
        expect({
          message: 'console.error called unexpectedly with',
          consoleMessage: { ...consoleMessage },
        }).toBeUndefined();
      }
    });
    // Give the app 5 seconds to spin up and ensure no errors happened
    await new Promise((resolve) => setTimeout(resolve, 5000));
  });

  test('basic auth', async () => {
    const mainWindow = (await spawnApp({
      targetUrl: new URL(AUTH_PATH, fixtureUrl).href,
      basicAuthUsername: 'user',
      basicAuthPassword: 'pass',
    })) as Page;
    expect(await mainWindow.locator('#auth-result').innerText()).toBe(
      'Success',
    );
  });

  test('basic auth - bad login', async () => {
    const mainWindow = (await spawnApp({
      targetUrl: new URL(AUTH_PATH, fixtureUrl).href,
      basicAuthUsername: 'userbad',
      basicAuthPassword: 'passbad',
    })) as Page;
    expect(await mainWindow.locator('#auth-result').innerText()).toBe(
      'Failure',
    );
  });

  test('basic auth without pre-providing', async () => {
    await spawnApp({ targetUrl: new URL(AUTH_PATH, fixtureUrl).href }, false);
    const mainWindow = await app.firstWindow();

    let loginWindow: Page | undefined;
    for (let i = 0; i < 50; i++) {
      loginWindow = app
        .windows()
        .find((window) => window !== mainWindow && !window.isClosed());
      if (loginWindow) {
        break;
      }
      await sleep(200);
    }

    expect(loginWindow).toBeDefined();
    const loginWindowPage = loginWindow as Page;

    await loginWindowPage.waitForLoadState('domcontentloaded');
    await loginWindowPage.waitForLoadState('load');

    const usernameField = await loginWindowPage.$('#username-input');
    expect(usernameField).not.toBeNull();
    await usernameField?.fill('user');

    const passwordField = await loginWindowPage.$('#password-input');
    expect(passwordField).not.toBeNull();
    await passwordField?.fill('pass');

    const submitButton = await loginWindowPage.$('#submit-form-button');
    expect(submitButton).not.toBeNull();

    // "Why is this here?" you may be asking yourself.
    // Because for some reason, on some linux boxes,
    // the click function will not work until this is done.
    // Why? I do not have access to the dark incantation
    // that would allow me to know such information.
    log.log({ submitButton });

    try {
      await submitButton?.click();
    } catch (error) {
      if (!loginWindowPage.isClosed()) {
        throw error;
      }
      log.warn('Login window closed while clicking submit; continuing.');
    }

    expect(await mainWindow.locator('#auth-result').innerText()).toBe(
      'Success',
    );
  });
});

function createInject(filename: string, contents: string): void {
  fs.writeFileSync(path.join(INJECT_DIR, filename), contents);
}

function nukeInjects(): void {
  if (!fs.existsSync(INJECT_DIR)) {
    return;
  }
  const injected = fs
    .readdirSync(INJECT_DIR)
    .filter((x) => x !== '_placeholder');
  injected.forEach((x) => fs.unlinkSync(path.join(INJECT_DIR, x)));
}

function nukeLogs(logFileDir: string): void {
  const logs = fs.readdirSync(logFileDir).filter((x) => x.endsWith('.log'));
  logs.forEach((x) => fs.unlinkSync(path.join(logFileDir, x)));
}

function showLogs(logFileDir: string): void {
  const logs = fs.readdirSync(logFileDir).filter((x) => x.endsWith('.log'));
  for (const logFile of logs) {
    log.log(fs.readFileSync(path.join(logFileDir, logFile)).toString());
  }
}
