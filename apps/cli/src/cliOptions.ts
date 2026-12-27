import { normalize } from 'node:path';

import type {
  BrowserWindowOptions,
  RawOptions,
} from '../shared/lib/options/model';
import { DEFAULT_ELECTRON_VERSION } from './constants';
import { camelCased, isArgFormatInvalid } from './helpers/helpers';
import { supportedArchs, supportedPlatforms } from './infer/inferOs';
import { parseJson } from './utils/parseUtils';

function toggle(
  brief: string,
  defaultValue = false,
  hidden = false,
): {
  kind: 'boolean';
  brief: string;
  default: boolean;
  hidden: boolean;
  withNegated: boolean;
} {
  return {
    kind: 'boolean',
    brief,
    default: defaultValue,
    hidden,
    withNegated: true,
  };
}

function value<T>(
  brief: string,
  parse: (input: string) => T,
  hidden = false,
): {
  kind: 'parsed';
  brief: string;
  parse: (input: string) => T;
  optional: true;
  hidden: boolean;
} {
  return {
    kind: 'parsed',
    brief,
    parse,
    optional: true,
    hidden,
  };
}

function choice<const T extends string>(
  brief: string,
  values: readonly T[],
  defaultValue?: T,
): {
  kind: 'enum';
  brief: string;
  values: readonly T[];
  optional: true;
  default: T | undefined;
} {
  return {
    kind: 'enum',
    brief,
    values,
    optional: true,
    default: defaultValue,
  };
}

function parseJsonOption<T>(input: string): T {
  const parsed = parseJson<T>(input);
  if (parsed === undefined) {
    throw new Error('Expected a JSON value');
  }
  return parsed;
}

function parseProcessEnvs(input: string): string {
  // Validate user input here and keep the JSON string expected by RawOptions.
  parseJson(input);
  return input;
}

export const flags = {
  // App Creation Options
  arch: choice(
    `the CPU architecture to build for (default: current Node's arch)`,
    supportedArchs,
  ),
  conceal: toggle('package the app source code into an asar archive'),
  electronLocales: value(
    'keep Electron languages from comma-separated locale tags plus English (default: all)',
    String,
  ),
  sourceMaps: toggle(
    'include Electron main process and preload source maps for this build',
  ),
  electronVersion: value(
    `specify the electron version to use (without the 'v'); see https://github.com/electron/electron/releases (default: ${DEFAULT_ELECTRON_VERSION})`,
    String,
  ),
  globalShortcuts: value(
    'define global keyboard shortcuts via a JSON file; See https://github.com/bjesuiter/web2desk/blob/main/API.md#global-shortcuts',
    normalize,
  ),
  icon: value(
    'application icon input (PNG, ICO, ICNS, JPEG, JPEG XL, or static WebP)',
    normalize,
  ),
  name: value(
    `specify the name of the app (default: the title of the page passed via targetUrl)`,
    String,
  ),
  overwrite: toggle(
    'Overwrite the output directory if it already exists',
    true,
  ),
  platform: choice(
    `the operating system platform to build for (default: current operating system)`,
    supportedPlatforms,
  ),
  portable: toggle(
    'make the app store its user data in the app folder; WARNING: see https://github.com/bjesuiter/web2desk/blob/main/API.md#portable for security risks',
  ),
  upgrade: value(
    'upgrade an app built by an older version of Web2Desk using the path to its executable',
    normalize,
  ),
  widevine: toggle(
    "use a Widevine-enabled version of Electron for DRM playback (use at your own risk, it's unofficial, provided by CastLabs)",
  ),
  // App Window Options
  alwaysOnTop: toggle('enable always on top window'),
  backgroundColor: value(
    "set the app background color, for better integration while the app is loading. Example value: '#2e2c29'",
    String,
  ),
  bookmarksMenu: value(
    'create a bookmarks menu (via JSON file); See https://github.com/bjesuiter/web2desk/blob/main/API.md#bookmarks-menu',
    normalize,
  ),
  browserwindowOptions: value(
    'override Electron BrowserWindow options (via JSON string); see https://github.com/bjesuiter/web2desk/blob/main/API.md#browserwindow-options',
    parseJsonOption<BrowserWindowOptions>,
  ),
  disableContextMenu: toggle('disable the context menu (right click)'),
  disableDevTools: toggle('disable developer tools (Ctrl+Shift+I / F12)'),
  fullScreen: toggle('always start the app full screen'),
  height: value(`set window default height in pixels (default: 800)`, Number),
  hideWindowFrame: toggle('disable window frame and controls'),
  showMenuBar: toggle('set menu bar visible'),
  maxHeight: value(
    `set window maximum height in pixels (default: unlimited)`,
    Number,
  ),
  maxWidth: value(
    `set window maximum width in pixels (default: unlimited)`,
    Number,
  ),
  maximize: toggle('always start the app maximized'),
  minHeight: value(`set window minimum height in pixels (default: 0)`, Number),
  minWidth: value(`set window minimum width in pixels (default: 0)`, Number),
  processEnvs: value(
    'a JSON string of key/value pairs to be set as environment variables before any browser windows are opened',
    parseProcessEnvs,
  ),
  singleInstance: toggle('allow only a single instance of the app'),
  tray: choice(
    "allow app to stay in system tray. If 'start-in-tray' is set as argument, don't show main window on first start",
    ['true', 'false', 'start-in-tray'],
    'false',
  ),
  width: value(`app window default width in pixels (default: 1280)`, Number),
  x: value('set window x location in pixels from left', Number),
  y: value('set window y location in pixels from top', Number),
  zoom: {
    kind: 'parsed' as const,
    brief: 'set the default zoom factor for the app',
    parse: Number,
    default: '1.0',
    optional: false as const,
  },
  // Internal Browser Options
  fileDownloadOptions: value(
    'a JSON string defining file download options; see https://github.com/sindresorhus/electron-dl',
    parseJsonOption<Record<string, unknown>>,
  ),
  inject: {
    ...value(
      'path to a CSS/JS file to be injected; pass multiple times to inject multiple files',
      String,
    ),
    variadic: true as const,
  },
  lang: value(
    `set the language or locale to render the web site as (e.g., "fr", "en-US", "es", etc.) (default: os language at runtime of the app)`,
    String,
  ),
  userAgent: value(
    "set the app's user agent string; may also use 'edge', 'firefox', or 'safari' to have one auto-generated",
    String,
  ),
  userAgentHonest: toggle(
    'use Electron’s original user agent (alias: --honest)',
  ),
  // Internal Browser Cache Options
  clearCache: toggle('prevent the app from preserving cache between launches'),
  diskCacheSize: value(
    `set the maximum disk space (in bytes) to be used by the disk cache (default: chromium default)`,
    Number,
  ),
  // URL Handling Options
  blockExternalUrls: toggle(
    `forbid navigation to URLs not considered "internal" (see '--internal-urls').  Instead of opening in an external browser, attempts to navigate to external URLs will be blocked`,
  ),
  internalUrls: value(
    `regex of URLs to consider "internal"; by default matches based on domain (see '--strict-internal-urls'); all other URLs will be opened in an external browser (default: URLs sharing the same base domain)`,
    String,
  ),
  strictInternalUrls: toggle('disable domain-based matching on internal URLs'),
  proxyRules: value(
    'proxy rules; see https://www.electronjs.org/docs/api/session#sessetproxyconfig',
    String,
  ),
  // Auth Options
  basicAuthPassword: value('basic http(s) auth password', String),
  basicAuthUsername: value('basic http(s) auth username', String),
  // Graphics Options
  disableGpu: toggle('disable hardware acceleration'),
  enableEs3Apis: toggle('force activation of WebGL 2.0'),
  ignoreGpuBlacklist: toggle('force WebGL apps to work on unsupported GPUs'),
  // (In)Security Options
  disableOldBuildWarningYesiknowitisinsecure: toggle(
    'disable warning shown when opening an app made too long ago; Web2Desk uses the Chrome browser (through Electron), and it is dangerous to keep using an old version of it',
  ),
  ignoreCertificate: toggle('ignore certificate-related errors'),
  insecure: toggle('enable loading of insecure content'),
  sandbox: {
    kind: 'boolean',
    brief:
      'keep Chromium renderer sandboxing enabled for website windows (default for new apps); --no-sandbox reduces isolation',
    optional: true,
    withNegated: true,
  } as const,
  // Flash Options (DEPRECATED)
  flash: toggle('enable Adobe Flash', false, true),
  flashPath: value(
    'path to Chrome flash plugin; find it in `chrome://plugins`',
    normalize,
    true,
  ),
  // Platform Specific Options
  appCopyright: value(
    '(macOS, windows only) set a human-readable copyright line for the app; maps to `LegalCopyright` metadata property on Windows, and `NSHumanReadableCopyright` on macOS',
    String,
  ),
  appVersion: value(
    '(macOS, windows only) set the version of the app; maps to the `ProductVersion` metadata property on Windows, and `CFBundleShortVersionString` on macOS',
    String,
  ),
  bounce: toggle(
    '(macOS only) make the dock icon bounce when the counter increases',
  ),
  buildVersion: value(
    '(macOS, windows only) set the build version of the app; maps to `FileVersion` metadata property on Windows, and `CFBundleVersion` on macOS',
    String,
  ),
  counter: toggle(
    '(macOS only) set a dock count badge, determined by looking for a number in the window title',
  ),
  darwinDarkModeSupport: toggle(
    '(macOS only) enable Dark Mode support on macOS 10.14+',
  ),
  fastQuit: toggle('(macOS only) quit app on window close'),
  titleBarStyle: choice(
    '(macOS only) set title bar style; consider injecting custom CSS (via --inject) for better integration',
    ['hidden', 'hiddenInset'],
  ),
  win32metadata: value(
    '(windows only) a JSON string of key/value pairs (ProductName, InternalName, FileDescription) to embed as executable metadata',
    parseJsonOption<NonNullable<RawOptions['win32metadata']>>,
  ),
  // Debug Options
  crashReporter: value('remote server URL to send crash reports', String),
  verbose: toggle('enable verbose/debug/troubleshooting logs'),
  quiet: toggle('suppress all logging'),
};

export const aliases = {
  a: 'arch',
  c: 'conceal',
  e: 'electronVersion',
  i: 'icon',
  n: 'name',
  p: 'platform',
  m: 'showMenuBar',
  u: 'userAgent',
  f: 'fastQuit',
  x: 'x',
  y: 'y',
} as const;

type FlagValue<Flag> = Flag extends { kind: 'boolean' }
  ? Flag extends { optional: true }
    ? boolean | undefined
    : boolean
  : Flag extends { values: readonly (infer Choice)[] }
    ? Choice | undefined
    : Flag extends { parse: (input: string) => infer Value }
      ? Flag extends { variadic: true }
        ? Value[] | undefined
        : Flag extends { optional: true }
          ? Value | undefined
          : Value
      : never;

export type CliFlags = {
  [Key in keyof typeof flags]: FlagValue<(typeof flags)[Key]>;
};

const flagDefinitions = new Map(Object.entries(flags));
const shortNames = new Map<string, string>(Object.entries(aliases));
const trayValues = new Set<string>(flags.tray.values);

// Translate legacy spellings and optional values before Stricli parses the command.
export function normalizeArgv(argv: readonly string[]): string[] {
  const normalized: string[] = [];
  const booleanPositions = new Map<string, number>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--') {
      normalized.push(...argv.slice(index));
      break;
    }
    if (isArgFormatInvalid(arg)) {
      throw new Error(
        `Invalid argument passed: ${arg}. Use a short flag like "-n" or a long flag like "--name". Run "web2desk --help" for help.`,
      );
    }

    const match =
      /^(--[a-z][\w.-]*)(?:=([\s\S]*))?$/.exec(arg) ??
      /^(-[a-z])=?([\s\S]*)$/.exec(arg);
    if (!match) {
      normalized.push(arg);
      continue;
    }
    let option = match[1];
    let input = match[2] || (arg.endsWith('=') ? '' : undefined);
    const spelling = option.startsWith('--')
      ? option.slice(2)
      : shortNames.get(option.slice(1));
    const key = camelCased(spelling ?? '');
    const negated = /^no[A-Z]/.test(key);
    const baseKey = negated ? key[2].toLowerCase() + key.slice(3) : key;
    const name = baseKey === 'honest' ? 'userAgentHonest' : baseKey;
    const definition = flagDefinitions.get(name);
    if (!definition || (negated && definition.kind !== 'boolean')) {
      normalized.push(arg);
      continue;
    }

    const next = argv[index + 1];
    if (definition.kind === 'boolean') {
      if (
        (!negated || name === 'sandbox') &&
        input === undefined &&
        (next === 'true' || next === 'false')
      ) {
        input = next;
        index += 1;
      }
      if (
        name === 'sandbox' &&
        input !== undefined &&
        input !== 'true' &&
        input !== 'false'
      ) {
        throw new Error(`${option} expects true or false`);
      }
      // yargs used the last occurrence and treated any explicit value other than "true" as false.
      const enabled = input === undefined || input === 'true';
      const token = `--${name}=${negated ? !enabled : enabled}`;
      const position = booleanPositions.get(name);
      if (position === undefined) {
        booleanPositions.set(name, normalized.length);
        normalized.push(token);
      } else {
        normalized[position] = token;
      }
      continue;
    }
    if (name === 'tray') {
      if (input === undefined && (next === '' || trayValues.has(next))) {
        input = next;
        index += 1;
      }
      input ||= 'true';
    }
    if (name === 'x' || name === 'y') {
      option = `-${name}`;
    }
    if (input === undefined) {
      normalized.push(option);
    } else if (!input || /[\r\n]/.test(input)) {
      // Stricli accepts empty and multiline values as separate tokens.
      normalized.push(option, input);
    } else {
      normalized.push(`${option}=${input}`);
    }
  }
  return normalized;
}
