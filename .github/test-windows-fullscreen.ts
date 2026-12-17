import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { _electron, type ElectronApplication } from 'playwright';

assert.equal(process.platform, 'win32');
const stage = resolve(process.argv[2]);
const cli = join(stage, 'node_modules', 'web2desk', 'lib', 'cli.js');
const { version: defaultElectron } = createRequire(import.meta.url)(
  'electron/package.json',
) as { version: string };
const run = promisify(execFile);
const requestUserAgents = new Map<string | undefined, string | undefined>();

async function eventually<T>(
  read: () => Promise<T>,
  expected: T,
): Promise<void> {
  const deadline = Date.now() + 5000;
  let actual;
  for (;;) {
    actual = await read();
    try {
      assert.deepEqual(actual, expected);
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(100);
    }
  }
}

async function press(
  app: ElectronApplication,
  key: number,
  modifier?: number,
): Promise<void> {
  const { pid, hwnd } = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.focus();
    return {
      pid: process.pid,
      hwnd: window.getNativeWindowHandle().readBigUInt64LE().toString(),
    };
  });
  const command = `
    $ErrorActionPreference = 'Stop'
    Add-Type @'
    public static class NativeKeys {
      [System.Runtime.InteropServices.DllImport("user32.dll")]
      public static extern System.IntPtr GetForegroundWindow();
      [System.Runtime.InteropServices.DllImport("user32.dll")]
      public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);
    }
'@
    if ([NativeKeys]::GetForegroundWindow().ToInt64() -ne ${hwnd}) {
      $null = (New-Object -ComObject WScript.Shell).AppActivate(${pid})
      Start-Sleep -Milliseconds 200
    }
    if ([NativeKeys]::GetForegroundWindow().ToInt64() -ne ${hwnd}) {
      throw 'The packaged app is not the foreground window'
    }
    ${modifier ? `[NativeKeys]::keybd_event(${modifier}, 0, 0, [UIntPtr]::Zero)` : ''}
    [NativeKeys]::keybd_event(${key}, 0, 0, [UIntPtr]::Zero)
    [NativeKeys]::keybd_event(${key}, 0, 2, [UIntPtr]::Zero)
    ${modifier ? `[NativeKeys]::keybd_event(${modifier}, 0, 2, [UIntPtr]::Zero)` : ''}
  `;
  await run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(command, 'utf16le').toString('base64'),
    ],
    { timeout: 10000 },
  );
}

async function verifyMenu(
  baseUrl: string,
  name: string,
  { showMenu = false, legacy = false, startFullscreen = false } = {},
): Promise<void> {
  const fixtureUrl = new URL(name, baseUrl);
  const url = fixtureUrl.href;
  const args = [
    '--name',
    name,
    '--platform',
    'win32',
    '--arch',
    'x64',
    '--icon',
    'packages/icns-wasm/fixtures/png.icns',
    '--width',
    '640',
    '--height',
    '480',
  ];
  if (showMenu) args.push('--show-menu-bar');
  if (legacy) args.push('--electron-version', '33.4.11');
  if (showMenu && !legacy) args.push('--conceal');
  if (startFullscreen) args.push('--full-screen');
  const { stdout, stderr } = await run('node', [cli, ...args, url, stage], {
    timeout: 120000,
  });
  console.log(stdout, stderr);

  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined) env[key] = value;
  delete env.PLAYWRIGHT_TEST;
  delete env.PLAYWRIGHT_CONFIG;
  const app = await _electron.launch({
    executablePath: join(stage, `${name}-win32-x64`, `${name}.exe`),
    args: [`--user-data-dir=${join(stage, `${name}-profile`)}`],
    env,
    timeout: 30000,
  });
  try {
    const page = await app.firstWindow();
    await page.waitForURL(url, {
      waitUntil: 'domcontentloaded',
      timeout: 10000,
    });
    const identity = await app.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      arch: process.arch,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
    }));
    const ua = await page.evaluate(() => navigator.userAgent);
    const httpUa = requestUserAgents.get(fixtureUrl.pathname);
    console.log(JSON.stringify({ name, ...identity, ua, httpUa }));
    assert.equal(identity.packaged, true);
    assert.equal(identity.arch, 'x64');
    assert.equal(identity.electron, legacy ? '33.4.11' : defaultElectron);
    assert(ua.includes(`Chrome/${identity.chrome}`), `Unexpected UA: ${ua}`);
    assert.equal(httpUa, ua, 'HTTP and renderer user agents differ');

    const state = (): Promise<{
      fullscreen: boolean;
      menu: boolean;
      autoHide: boolean;
    }> =>
      app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0];
        return {
          fullscreen: window.isFullScreen(),
          menu: window.isMenuBarVisible(),
          autoHide: window.isMenuBarAutoHide(),
        };
      });
    const checkState = async (
      label: string,
      fullscreen: boolean,
      menu: boolean,
    ): Promise<void> => {
      await eventually(state, { fullscreen, menu, autoHide: !showMenu });
      console.log(JSON.stringify({ name, label, ...(await state()) }));
    };
    const copyUrl = async (): Promise<void> => {
      await app.evaluate(({ clipboard }) =>
        clipboard.writeText('before shortcut'),
      );
      await press(app, 0x4c, 0x11); // Ctrl+L
      await eventually(
        () => app.evaluate(({ clipboard }) => clipboard.readText()),
        url,
      );
    };

    if (startFullscreen) {
      const initialState = await state();
      console.log(
        JSON.stringify({
          name,
          label: 'started in full screen',
          ...initialState,
        }),
      );
      assert.equal(initialState.fullscreen, true);
      await press(app, 0x7a);
      await checkState('left startup full screen via F11', false, true);
      assert.equal(initialState.menu, legacy);
      await copyUrl();
    }

    await checkState('before F11', false, showMenu);
    await press(app, 0x7a); // F11
    await checkState('entered full screen via F11', true, legacy && showMenu);
    await copyUrl();
    await press(app, 0x7a);
    await checkState('left full screen via F11', false, showMenu);
    await copyUrl();
    if (!showMenu) {
      await press(app, 0x12); // Alt reveals the auto-hidden menu.
      await checkState('revealed auto-hidden menu via Alt', false, true);
    }
    console.log(`${name}: Ctrl+L worked during and after full screen`);
  } finally {
    await app.close();
  }
}

const fixture = createServer((request, response) => {
  requestUserAgents.set(request.url, request.headers['user-agent']);
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end('<!doctype html><title>Full-screen test</title><p>Web2Desk</p>');
});

try {
  fixture.listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  const address = fixture.address();
  assert(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/`;
  await verifyMenu(url, 'BaselineDefault', { legacy: true });
  await verifyMenu(url, 'BaselineMenu', { legacy: true, showMenu: true });
  await verifyMenu(url, 'DefaultMenu');
  await verifyMenu(url, 'VisibleMenu', { showMenu: true });
  await verifyMenu(url, 'BaselineStartupMenu', {
    legacy: true,
    showMenu: true,
    startFullscreen: true,
  });
  await verifyMenu(url, 'StartupMenu', {
    showMenu: true,
    startFullscreen: true,
  });
} finally {
  await fixture[Symbol.asyncDispose]();
}
