import { Writable } from 'node:stream';

import type { RawOptions } from '../shared/lib/options/model';
import { runCli } from './runCli';

const url = 'https://example.com';

async function invoke(...argv: string[]): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
  build: import('vitest').Mock<(_options: RawOptions) => Promise<void>>;
}> {
  let stdout = '';
  let stderr = '';
  const build = vi
    .fn<(_options: RawOptions) => Promise<void>>()
    .mockResolvedValue(undefined);
  const exitCode = await runCli(argv, {
    process: {
      stdout: new Writable({
        write(chunk: Buffer, _encoding, done): void {
          stdout += chunk.toString();
          done();
        },
      }),
      stderr: new Writable({
        write(chunk: Buffer, _encoding, done): void {
          stderr += chunk.toString();
          done();
        },
      }),
    },
    build,
  });
  return { exitCode, stdout, stderr, build };
}

async function parse(...argv: string[]): Promise<RawOptions> {
  const { build, exitCode, stderr } = await invoke(...argv);
  if (exitCode !== 0 || !build.mock.calls[0]) {
    throw new Error(stderr || 'CLI did not invoke the build');
  }
  expect(build).toHaveBeenCalledTimes(1);
  return build.mock.calls[0][0];
}

describe('Web2Desk CLI', () => {
  test.each(['--help', '-h'])(
    '%s shows help and exits successfully',
    async (flag) => {
      const result = await invoke(url, flag);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('web2desk <targetUrl> [outputDirectory]');
      expect(result.stdout).toContain('web2desk --upgrade <pathToExistingApp>');
      expect(result.stdout).toContain('WEB2DESK_APPS_DIR');
      expect(result.stdout).toContain('--no-overwrite');
      expect(result.stdout).toContain('--no-sandbox');
      expect(result.stdout).not.toContain('--flash');
      expect(result.build).not.toHaveBeenCalled();
    },
  );

  test.each(['--version', '-v'])('%s prints only the version', async (flag) => {
    const result = await invoke(url, flag);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/^\d+\.\d+\.\d+[^\n]*\n$/);
    expect(result.stderr).toBe('');
    expect(result.build).not.toHaveBeenCalled();
  });

  test('filters Electron languages only on request', async () => {
    expect(
      (await parse(url, '--lang', 'de-DE')).electronLocales,
    ).toBeUndefined();
    expect(
      (await parse(url, '--electron-locales', 'de-DE,fr')).electronLocales,
    ).toBe('de-DE,fr');
  });

  test('includes app source maps only on request', async () => {
    expect((await parse(url, '--verbose')).sourceMaps).toBe(false);
    expect((await parse(url, '--source-maps')).sourceMaps).toBe(true);
  });

  test('reads URL and destination as strings and accepts interleaved options', async () => {
    expect(await parse('-n', 'A site', url, '--conceal', '001')).toMatchObject({
      targetUrl: url,
      out: '001',
      conceal: true,
      name: 'A site',
    });
  });

  test('treats options after -- as positional arguments', async () => {
    expect(await parse(url, '--', '--help')).toMatchObject({
      targetUrl: url,
      out: '--help',
    });
  });

  test('upgrades with an optional destination on either side of the flag', async () => {
    expect(await parse('--upgrade', 'App.app')).toMatchObject({
      upgrade: 'App.app',
    });
    for (const argv of [
      ['tmp', '--upgrade', 'App.app'],
      ['--upgrade', 'App.app', 'tmp'],
    ]) {
      const options = await parse(...argv);
      expect(options).toMatchObject({ out: 'tmp', upgrade: 'App.app' });
      expect(options.targetUrl).toBeUndefined();
    }
  });

  test.each([
    { argv: [], message: 'either a targetUrl or the --upgrade option' },
    { argv: [url, '--upgrade', 'App.app'], message: 'not both' },
    { argv: [url, 'tmp', '--upgrade', 'App.app'], message: 'not both' },
    { argv: [url, '-p', 'os2'], message: 'os2' },
    { argv: [url, '--arch', '486'], message: '486' },
    { argv: [url, '--sandbox=invalid'], message: '--sandbox' },
    { argv: [url, '--title-bar-style', 'cool'], message: 'cool' },
    { argv: [url, '--tray=invalid'], message: 'invalid' },
    {
      argv: [url, '--browserwindow-options', '{broken'],
      message: '--browserwindow-options',
    },
    { argv: [url, '--process-envs', '{broken'], message: '--process-envs' },
    { argv: [url, '--platfrm', 'linux'], message: '--platfrm' },
    { argv: [url, '--n'], message: 'Invalid argument' },
    { argv: [url, '-cm'], message: 'Invalid argument' },
    { argv: [url, '--upgrade'], message: '--upgrade' },
    { argv: [url, 'tmp', 'extra'], message: 'Too many arguments' },
  ])('reports parse errors for $argv', async ({ argv, message }) => {
    const result = await invoke(...argv);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(message);
    expect(result.build).not.toHaveBeenCalled();
  });

  test.each([
    ['-a', 'arm64', 'arch', 'arm64'],
    ['-e', '25.9.8', 'electronVersion', '25.9.8'],
    ['-i', 'icons/../icon.png', 'icon', 'icon.png'],
    ['-n', 'Google', 'name', 'Google'],
    ['-p', 'mac', 'platform', 'mac'],
    ['-u', 'FIREFOX', 'userAgent', 'FIREFOX'],
    ['--app-copyright', '(c) Web2Desk', 'appCopyright', '(c) Web2Desk'],
    ['--app-version', '2.0.0', 'appVersion', '2.0.0'],
    ['--background-color', '#FFAA88', 'backgroundColor', '#FFAA88'],
    ['--basic-auth-username', 'user', 'basicAuthUsername', 'user'],
    ['--basic-auth-password', '123', 'basicAuthPassword', '123'],
    ['--bookmarks-menu', 'bookmarks.json', 'bookmarksMenu', 'bookmarks.json'],
    ['--build-version', '3.0.0', 'buildVersion', '3.0.0'],
    ['--crash-reporter', url, 'crashReporter', url],
    ['--flash-path', 'pathToFlash', 'flashPath', 'pathToFlash'],
    [
      '--global-shortcuts',
      'shortcuts.json',
      'globalShortcuts',
      'shortcuts.json',
    ],
    ['--internal-urls', '.*', 'internalUrls', '.*'],
    ['--lang', 'fr', 'lang', 'fr'],
    ['--proxy-rules', 'RULE: PROXY', 'proxyRules', 'RULE: PROXY'],
    ['--title-bar-style', 'hiddenInset', 'titleBarStyle', 'hiddenInset'],
  ])('%s passes a value to the build', async (flag, value, key, expected) => {
    expect(await parse(url, flag, value)).toHaveProperty(key, expected);
  });

  test('parses JSON options and preserves the process-envs JSON string', async () => {
    const envs = '{ "TIER": "test" }';
    expect(
      await parse(
        url,
        '--browserwindow-options={\n  "test": 456\n}',
        '--fileDownloadOptions',
        '{"test":789}',
        '--process-envs',
        envs,
        '--win32metadata',
        '{"ProductName":"Web app"}',
      ),
    ).toMatchObject({
      browserwindowOptions: { test: 456 },
      fileDownloadOptions: { test: 789 },
      processEnvs: envs,
      win32metadata: { ProductName: 'Web app' },
    });
  });

  test('keeps repeated injections in order and leaves the destination positional', async () => {
    expect(
      await parse(url, '--inject=test.js', '--inject', 'test.css', 'out'),
    ).toMatchObject({
      inject: ['test.js', 'test.css'],
      out: 'out',
    });
  });

  test('preserves empty strings and equals signs in option values', async () => {
    expect(
      await parse(url, '--name=', '--basic-auth-password=--secret=x=y'),
    ).toMatchObject({
      name: '',
      basicAuthPassword: '--secret=x=y',
    });
  });

  test.each([
    ['--always-on-top', 'alwaysOnTop'],
    ['--block-external-urls', 'blockExternalUrls'],
    ['--bounce', 'bounce'],
    ['--clear-cache', 'clearCache'],
    ['-c', 'conceal'],
    ['--counter', 'counter'],
    ['--darwin-dark-mode-support', 'darwinDarkModeSupport'],
    ['--disable-context-menu', 'disableContextMenu'],
    ['--disable-dev-tools', 'disableDevTools'],
    ['--disable-gpu', 'disableGpu'],
    [
      '--disable-old-build-warning-yesiknowitisinsecure',
      'disableOldBuildWarningYesiknowitisinsecure',
    ],
    ['--enable-es3-apis', 'enableEs3Apis'],
    ['-f', 'fastQuit'],
    ['--flash', 'flash'],
    ['--full-screen', 'fullScreen'],
    ['--hide-window-frame', 'hideWindowFrame'],
    ['--honest', 'userAgentHonest'],
    ['--ignore-certificate', 'ignoreCertificate'],
    ['--ignore-gpu-blacklist', 'ignoreGpuBlacklist'],
    ['--insecure', 'insecure'],
    ['--maximize', 'maximize'],
    ['--portable', 'portable'],
    ['-m', 'showMenuBar'],
    ['--single-instance', 'singleInstance'],
    ['--strict-internal-urls', 'strictInternalUrls'],
    ['--verbose', 'verbose'],
    ['--quiet', 'quiet'],
    ['--widevine', 'widevine'],
  ])('%s enables a switch that defaults to false', async (flag, key) => {
    expect(await parse(url)).toHaveProperty(key, false);
    expect(await parse(url, flag)).toHaveProperty(key, true);
  });

  test('keeps negated, explicit boolean and overwrite forms', async () => {
    expect(await parse(url)).toMatchObject({ overwrite: true });
    expect(
      await parse(
        url,
        '--no-overwrite',
        '--no-maximize',
        '-f=false',
        '--portable',
        'false',
      ),
    ).toMatchObject({
      overwrite: false,
      maximize: false,
      fastQuit: false,
      portable: false,
    });
    expect(await parse(url, '--no-overwrite=false')).toMatchObject({
      overwrite: true,
    });
    expect(await parse(url, '--overwrite=false')).toMatchObject({
      overwrite: false,
    });
  });

  test('uses the last boolean switch even when aliases and negations differ', async () => {
    expect(
      await parse(
        url,
        '--no-overwrite',
        '--overwrite',
        '-m',
        '--no-show-menu-bar',
      ),
    ).toMatchObject({ overwrite: true, showMenuBar: false });
    expect(await parse(url, '--overwrite', '--no-overwrite')).toMatchObject({
      overwrite: false,
    });
  });

  test('distinguishes an omitted sandbox choice from an explicit change', async () => {
    expect((await parse(url)).noSandbox).toBeUndefined();
    expect((await parse(url, '--no-sandbox')).noSandbox).toBe(true);
    expect((await parse(url, '--no-sandbox', '--sandbox')).noSandbox).toBe(
      false,
    );
    expect((await parse(url, '--sandbox', '--no-sandbox')).noSandbox).toBe(
      true,
    );
  });

  test.each([
    ['--disk-cache-size', 'diskCacheSize'],
    ['--height', 'height'],
    ['--max-height', 'maxHeight'],
    ['--max-width', 'maxWidth'],
    ['--min-height', 'minHeight'],
    ['--min-width', 'minWidth'],
    ['--width', 'width'],
    ['--x', 'x'],
    ['--y', 'y'],
    ['--zoom', 'zoom'],
  ])('%s accepts numeric values', async (flag, key) => {
    expect(await parse(url, flag, '123')).toHaveProperty(key, 123);
    expect(await parse(url, flag, 'abcd')).toHaveProperty(key, NaN);
  });

  test('accepts signed coordinates in short and long forms', async () => {
    expect(await parse(url, '-x-4', '--y=-9')).toMatchObject({ x: -4, y: -9 });
  });

  test.each([
    { argv: [], value: 'false' },
    { argv: ['--tray'], value: 'true' },
    { argv: ['--tray', 'true'], value: 'true' },
    { argv: ['--tray', 'false'], value: 'false' },
    { argv: ['--tray=start-in-tray'], value: 'start-in-tray' },
  ])('parses the optional tray value $argv', async ({ argv, value }) => {
    expect(await parse(...argv, url)).toMatchObject({
      tray: value,
      targetUrl: url,
      zoom: 1,
    });
  });

  test.each([['--tray', ''], ['--tray=']].map((argv) => ({ argv })))(
    'accepts an empty tray value $argv with an explicit destination',
    async ({ argv }) => {
      expect(await parse(url, 'output', ...argv)).toMatchObject({
        targetUrl: url,
        out: 'output',
        tray: 'true',
      });
    },
  );
});
