# API

## Table of Contents

- [Packaging Squirrel-based installers](#packaging-squirrel-based-installers)
- [Command Line](#command-line)
  - [Target URL](#target-url)
  - [[dest]](#dest)
  - [Help](#help)
  - [Version](#version)
  - [App Creation Options](#app-creation-options)
    - [[arch]](#arch)
    - [[conceal]](#conceal)
    - [[electron-locales]](#electron-locales)
    - [[source-maps]](#source-maps)
    - [[electron-version]](#electron-version)
      - [Upgrading very old cookie profiles](#upgrading-very-old-cookie-profiles)
    - [[global-shortcuts]](#global-shortcuts)
    - [[icon]](#icon)
    - [[name]](#name)
    - [[no-overwrite]](#no-overwrite)
    - [[platform]](#platform)
    - [[portable]](#portable)
    - [[upgrade]](#upgrade)
    - [[widevine]](#widevine)
  - [App Window Options](#app-window-options)
    - [[always-on-top]](#always-on-top)
    - [[background-color]](#background-color)
    - [[bookmarks-menu]](#bookmarks-menu)
    - [[browserwindow-options]](#browserwindow-options)
    - [[disable-context-menu]](#disable-context-menu)
    - [[disable-dev-tools]](#disable-dev-tools)
    - [[full-screen]](#full-screen)
    - [[height]](#height)
    - [[hide-window-frame]](#hide-window-frame)
    - [[max-height]](#max-height)
    - [[max-width]](#max-width)
    - [[maximize]](#maximize)
    - [[min-height]](#min-height)
    - [[min-width]](#min-width)
    - [[process-envs]](#process-envs)
    - [[show-menu-bar]](#show-menu-bar)
    - [[single-instance]](#single-instance)
    - [[title-bar-style]](#title-bar-style)
    - [[tray]](#tray)
    - [[width]](#width)
    - [[x]](#x)
    - [[y]](#y)
    - [[zoom]](#zoom)
  - [Internal Browser Options](#internal-browser-options)
    - [[file-download-options]](#file-download-options)
    - [[inject]](#inject)
    - [[lang]](#lang)
    - [[user-agent]](#user-agent)
    - [[user-agent-honest]](#user-agent-honest)
  - [Internal Browser Cache Options](#internal-browser-cache-options)
    - [[clear-cache]](#clear-cache)
    - [[disk-cache-size]](#disk-cache-size)
  - [URL Handling Options](#url-handling-options)
    - [[block-external-urls]](#block-external-urls)
    - [[internal-urls]](#internal-urls)
      - [[internal-login-pages]](#internal-login-pages)
    - [[strict-internal-urls]](#strict-internal-urls)
    - [[proxy-rules]](#proxy-rules)
  - [Auth Options](#auth-options)
    - [OAuth redirects in Electron 45](#oauth-redirects-in-electron-45)
    - [[basic-auth-username] and [basic-auth-password]](#basic-auth-username-and-basic-auth-password)
  - [Graphics Options](#graphics-options)
    - [[disable-gpu]](#disable-gpu)
    - [[enable-es3-apis]](#enable-es3-apis)
    - [[ignore-gpu-blacklist]](#ignore-gpu-blacklist)
  - [(In)Security Options](#insecurity-options)
    - [[disable-old-build-warning-yesiknowitisinsecure]](#disable-old-build-warning-yesiknowitisinsecure)
    - [[ignore-certificate]](#ignore-certificate)
    - [[insecure]](#insecure)
    - [[no-sandbox]](#no-sandbox)
  - [Platform Specific Options](#platform-specific-options)
    - [[app-copyright]](#app-copyright)
    - [[app-version]](#app-version)
    - [[bounce]](#bounce)
    - [[build-version]](#build-version)
    - [[counter]](#counter)
    - [[darwin-dark-mode-support]](#darwin-dark-mode-support)
    - [[fast-quit]](#fast-quit)
    - [[win32metadata]](#win32metadata)
  - [Debug Options](#debug-options)
    - [[crash-reporter]](#crash-reporter)
    - [[verbose]](#verbose)
    - [[quiet]](#quiet)
  - [Flash Options (Deprecated)](#flash-options-deprecated)
    - [[flash] and [flash-path] (DEPRECATED)](#flash-and-flash-path-deprecated)
- [Programmatic API](#programmatic-api)
- [Accessing The Electron Session](#accessing-the-electron-session)

## Packaging Squirrel-based installers

See [PR #744 - Support packaging Web2Desk applications into Squirrel-based installers](https://github.com/nativefier/nativefier/pull/744)

## Command Line

```bash
web2desk [options] [targetUrl] [dest]
```

#### Target URL

Pass a website URL to create an app, or use [`--upgrade`](#upgrade) with the path to an existing app.

#### [dest]

Choose where to write the app.
If you omit this directory, the CLI uses `WEB2DESK_APPS_DIR` when set and otherwise uses the current working directory.

**Tip:** Add `export WEB2DESK_APPS_DIR=~/Applications/` to your
`~/.bashrc` (or `~/.zshrc` or similar) to set the default app destination
if none is passed. This lets you simply run `web2desk example.com` and
have the app automatically built in your Applications folder.

#### Help

```
-h, --help
```

Prints the usage information.

#### Version

```
-v, --version
```

Prints the installed version of Web2Desk.

Unknown options, missing option values, repeated non-boolean options other than
`--inject`, and extra positional arguments cause an error (exit code 1).
Pass one file per `--inject` occurrence. Numeric-looking destinations such as
`001` retain their spelling.

### App Creation Options

#### [arch]

```
-a, --arch <value>
```

The processor architecture to target when building.

- Default: the architecture of the installed version of node (usually the architecture of the build-time machine).
  - To test your default architecture you can run
    ```
    node -p "process.arch"
    ```
    (See https://nodejs.org/api/os.html#os_os_arch)
  - Please note: On M1 Macs, unless an arm64 version of brew is used to install nodejs, the version installed will be an `x64` version run through Rosetta, and will result in an `x64` app being generated. If this is not desired, either specify `-a arm64` to build for M1, or re-install node with an arm64 version of brew. See https://github.com/nativefier/nativefier/issues/1089
- With the default runtime, use `x64` or `arm64`, or use `universal` for macOS.
- The default runtime has no Linux `armv7l` or Windows `ia32` build.
  For a legacy Linux ARM build, use `--arch armv7l --electron-version 43.9.2`
  with the Linux target. For legacy 32-bit Windows, the JavaScript API accepts
  `platform: 'win32', arch: 'ia32', electronVersion: '43.9.2'`.
- When specifying `universal` you must be building for the `darwin`, `mas`, `mac`, or `osx` platforms. This will generate a universal (M1 and x86) app.

Note: careful to not conflate _platform_ with _architecture_. If you want for example a Linux or Mac build, it's `--platform` you are looking for. See its documentation for details.

#### [conceal]

```
-c, --conceal
```

Specifies if the source code within the packaged app should be packaged into an archive, defaults to false, [read more](https://www.electronjs.org/docs/latest/glossary#asar).

#### [electron-locales]

Use `--electron-locales de-DE,fr` (API option `electronLocales: 'de-DE,fr'`) to package only the requested Electron UI languages and English as a fallback. All regional and grammatical variants of each language are kept. Invalid tags and languages missing from the target Electron distribution fail the build.

By default all languages ship so the app can follow the user's OS language. This build option is independent of [lang](#lang), which sets the website language. For example, combine `--lang de-DE --electron-locales de-DE` for a German deployment. Repeat the filter on upgrades. Use a fresh output directory for size measurements because in-place upgrades can leave old locale files behind.

See the [macOS arm64 measurements](docs/electron-size.md).

#### [source-maps]

Use `--source-maps` (API option `sourceMaps: true`) to include inline source maps for the Electron main process and preload script when debugging a generated app. This also works with `--conceal`. The maps omit original source text.

By default, generated apps omit source maps. Request them again on each upgrade. This setting is independent of CLI diagnostics and `--verbose`.

#### [electron-version]

```
-e, --electron-version <value>
```

Electron version without the `v`. The default, Electron 45.8.1, requires
macOS 13 (Ventura) or later on Intel and Apple Silicon to run a generated
app. You can select an older Electron release when building a new app if
its target binary is available. See the
[Electron releases](https://github.com/electron/electron/releases)
and [Electron 45 breaking changes](https://github.com/electron/electron/blob/v45.8.1/docs/breaking-changes.md#breaking-changes-in-450).

Electron 32 deletes the WebSQL `databases` directory from the app's profile
on first launch. If the site uses WebSQL, export its data with a runtime
that can still read it and back up the entire profile before launching
the upgraded app. Restore that full backup before running the older
runtime again. See the [Electron 32 breaking changes](https://www.electronjs.org/docs/latest/breaking-changes/#breaking-api-changes-320).

##### Upgrading very old cookie profiles

Fully quit the old app and back up both the app and its entire profile,
including any cookie database sidecar files. For portable apps, include the
`appData` directory in the backup. Keep the backup untouched and use a separate
working copy on the original OS account so OS-backed cookie encryption remains
available. If the cookie store is readable with SQLite, open it read-only and
check `SELECT value FROM meta WHERE key = 'version';`. Depending on the runtime,
the database may be at `Cookies` or `Network/Cookies` inside the profile.

A direct jump to Electron 40 can discard the cookies from a schema 19 profile.
These staged paths preserved the fixture cookies on Linux arm64:

| Starting runtime and schema | Intermediate Electron runtimes to launch in order |
| --- | --- |
| Electron 27.3.11, schema 18 | 38.8.6 → 39.8.10 → 40.10.6 |
| Electron 28.3.3, schema 19 | 39.8.10 → 40.10.6 |

Use the matching intermediate app builds, with the same app identity and
working profile, on the same OS. Start and fully quit each runtime in order,
confirming the expected session survives each step, then try the current build.
The current Web2Desk `--upgrade` path uses the default runtime even when given
an explicit Electron version. Use separate intermediate builds for the profile
stages. If a stage fails or your profile has a different old schema, keep the
backup and verify a path on a fresh copy before upgrading the live app.

#### [icon]

Without an explicit icon, Web2Desk compares the actual pixel dimensions of
square icons from the page, its web app manifest, common icon paths and the
icon store. It prefers dedicated icons over social previews. Automatic icon
discovery skips SVG favicons.

```
-i, --icon <path>
```

Pass a PNG, ICO, ICNS, JPEG (`.jpg` or `.jpeg`), JPEG XL (`.jxl`), or static
WebP (`.webp`) file. Animated WebP is rejected. Convert SVG, GIF, BMP, and TIFF
artwork to a supported format before using it as an icon.

Web2Desk generates a multi-size ICO for Windows, an ICNS for macOS Finder and
Dock, and a PNG for Linux and the macOS tray. When converting a multi-image
ICO, it uses the image with the largest pixel area. A supplied ICO that is
already suitable for Windows keeps all its representations.

#### [name]

```
-n, --name <value>
```

Set the application name explicitly to override automatic naming.

With just a URL, Web2Desk reads the `<title>` from the fetched HTML without
launching a browser or running the site's JavaScript.

If the title is empty, missing, longer than 40 characters, generic (such as
“Webapp”), or unsuitable as a filename, Web2Desk uses the hostname with dots
replaced by spaces. For example, an empty HTML title at `https://bgf.center`
yields `bgf center`.

Note to Linux users: do not put spaces if you define the app name yourself with `--name`, as this will cause problems (tested on Ubuntu 14.04) when pinning a packaged app to the launcher.

#### [no-overwrite]

```
--no-overwrite
```

Specifies if the destination directory should be not overwritten, defaults to false.

#### [platform]

```
-p, --platform <value>
```

- Default: current operating system.
  - To test your default platform you can run
    ```
    node -p "process.platform"
    ```
    (See https://nodejs.org/api/os.html#os_os_platform)
- Can be overwritten by specifying either `linux`, `windows`, `osx` or `mas` for a Mac App Store specific build.

Note: careful to not conflate _platform_ with _architecture_. If you want for example a 32bit build or an ARM build, it's `--arch` you are looking for. See its documentation for details.

For backwards compatibility, less-clear values `win32` (for Windows) and `darwin`, `mac` (for macOS) are supported.

#### [portable]

```
--portable
```

_[New in 43.1.0]_ Make your app store its user data (cookies, cache, etc) inside the app folder, making it "portable" in the sense popularized by [PortableApps.com](https://portableapps.com/): you can carry it around e.g. on a USB key, and it will work the same with your data.

_IMPORTANT SECURITY NOTICE_: when creating a portable app, all data accumulated after running the app (including login information, cache, cookies), will be saved in the app folder. If this app is then shared with others, THEY WILL HAVE THAT ACCUMULATED DATA, POTENTIALLY INCLUDING ACCESS TO ANY ACCOUNTS YOU LOGGED INTO.

→ Best practice to _distribute apps_ using this flag:

1. Create your application with this flag
2. Test it
3. Delete your application and containing folder
4. Recreate it in the same way you did in step 1
5. Distribute the app without opening it

#### [upgrade]

```
--upgrade <pathToExistingApp>
```

_[New in 43.1.0]_ This option will attempt to extract all existing options from the old app, and upgrade it using the current Web2Desk CLI.

_Important data safety note_: This action is an in-place upgrade, and will REPLACE the current application. In case this feature does not work as intended or as the user may wish, it is advised to make a backup of the app to be upgraded before using, or specify an alternate directory as you would when creating a new file.\*\*

Pass the executable of an existing app. Web2Desk also reads legacy `nativefier.json` files during upgrades and keeps the original profile directory and bundle ID. New apps use `web2desk.json` and a new profile directory. "Executable" means: the `.exe` file on Windows, the executable on Linux, or the `.app` on macOS. The executable must be living in the original context where it was generated (i.e., on Windows and Linux, the exe file must still be in the folder containing the generated `resources` directory).

#### [widevine]

```
--widevine
```

_[New in 11.0.2]_ Use a Widevine-enabled version of Electron for DRM playback, see https://github.com/castlabs/electron-releases.

`--widevine` uses the project's CastLabs Electron pin when `--electron-version` is omitted. Pass `--electron-version` to select an exact CastLabs release for your platform and architecture.

Note: some sites using Widevine (like Udemy or HBO Max) may still refuse to load videos, and require EVS-signing your Web2Desk app to work. Try signing your app using CastLabs tools. See https://github.com/castlabs/electron-releases/wiki/EVS and [#1147](https://github.com/nativefier/nativefier/issues/1147#issuecomment-828750362). TL;DR:

```bash
# Install CastLabs tools:
pip install --upgrade castlabs-evs

# Sign up:
python3 -m castlabs_evs.account signup

# Sign your app
python -m castlabs_evs.vmp sign-pkg Udemy-win32-x64
```

### App Window Options

#### [always-on-top]

```
--always-on-top
```

_[New in 7.6.0]_ Enable always on top for the packaged application.

#### [background-color]

```
--background-color <string>
```

_[New in 7.7.0]_ See https://electronjs.org/docs/api/browser-window#setting-backgroundcolor

#### [bookmarks-menu]

```
--bookmarks-menu <string>
```

_[New in 43.1.0]_ Path to a JSON file defining a bookmarks menu. In addition to containing a list of bookmarks, this file customizes the name of the menu and (optionally) allows assigning keyboard shortcuts to bookmarks.

This menu is a simple list; folders are not supported.

Your `menuLabel` can be bound to a `Alt + letter` shortcut using the letter `&` before the `letter` you want. Be careful to not conflict with the letter of other menus!

Keyboard shortcuts can use the modifier keys `Cmd`, `Ctrl`, `CmdOrCtrl`, `Alt`, `Option`, `AltGr`, `Shift`, and `Super`. See [the Electron documentation](https://www.electronjs.org/docs/api/accelerator) for more information.

Example of such a JSON file:

```json
{
  "menuLabel": "&Music",
  "bookmarks": [
    {
      "title": "lofi.cafe",
      "url": "https://lofi.cafe/",
      "type": "link",
      "shortcut": "CmdOrCtrl+1"
    },
    {
      "title": "beats to relax/study to",
      "url": "https://www.youtube.com/watch?v=5qap5aO4i9A",
      "type": "link",
      "shortcut": "CmdOrCtrl+2"
    },
    {
      "type": "separator"
    },
    {
      "title": "RÜFÜS DU SOL Live from Joshua Tree",
      "type": "link",
      "url": "https://www.youtube.com/watch?v=Zy4KtD98S2c"
    }
  ]
}
```

#### [browserwindow-options]

```
--browserwindow-options <json-string>
```

_[New in 7.7.0]_ A JSON string that will be sent directly into Electron BrowserWindow options.
See [Electron's BrowserWindow API Documentation](https://electronjs.org/docs/api/browser-window#new-browserwindowoptions) for the complete list of options.

Web2Desk sets the website renderer's sandbox, Node integration, context isolation,
and webview settings. Use [`--no-sandbox`](#no-sandbox) to change the sandbox.
Other compatible BrowserWindow options, such as fonts and size, still apply.

On macOS, Electron 27 removed the `appearance-based`, `light`, `dark`,
`medium-light`, and `ultra-dark` vibrancy values. Choose a vibrancy value
supported by your selected Electron release.

Example:

```bash
web2desk <your-website> --browserwindow-options '{ "webPreferences": { "defaultFontFamily": { "standard": "Comic Sans MS", "serif": "Comic Sans MS" } } }'
```

#### [disable-context-menu]

```
--disable-context-menu
```

Disable the context menu

#### [disable-dev-tools]

```
--disable-dev-tools
```

Disable the Chrome developer tools

#### [full-screen]

```
--full-screen
```

Makes the packaged app start in full screen.

#### [height]

```
--height <value>
```

Height of the packaged application, defaults to `800px`.

#### [hide-window-frame]

```
--hide-window-frame
```

Disable window frame and controls.

#### [max-height]

```
--max-height <value>
```

Maximum height of the packaged application, default is no limit.

#### [max-width]

```
--max-width <value>
```

Maximum width of the packaged application, default is no limit.

#### [maximize]

```
--maximize
```

Makes the packaged app start maximized.

#### [min-height]

```
--min-height <value>
```

Minimum height of the packaged application, defaults to `0`.

#### [min-width]

```
--min-width <value>
```

Minimum width of the packaged application, defaults to `0`.

#### [process-envs]

```
--process-envs <json-string>
```

a JSON string of key/value pairs to be set as environment variables before any browser windows are opened.

Example:

```bash
web2desk <your-geolocation-enabled-website> --process-envs '{"GOOGLE_API_KEY": "<your-google-api-key>"}'
```

#### [show-menu-bar]

```
-m, --show-menu-bar
```

Keeps the menu bar visible in a regular window. On Windows with Electron 34 and
later, the menu bar is hidden during full screen and restored when you leave it.

#### [single-instance]

```
--single-instance
```

Prevents application from being run multiple times. If such an attempt occurs the already running instance is brought to front.

#### [title-bar-style]

```
--title-bar-style <value>
```

_[New in 7.6.4]_ (macOS only) Sets the style for the app's title bar. See more details at electron's [Frameless Window](https://www.electronjs.org/pt/docs/latest/api/frameless-window) documentation.

Consider injecting a custom CSS (via `--inject`) for better integration. Specifically, the CSS should specify a draggable region. For instance, if the target website has a `<header>` element, you can make it draggable like so.

```css
/* site.css */

/* header is draggable... */
header {
  -webkit-app-region: drag;
}

/* but any buttons inside the header shouldn't be draggable */
header button {
  -webkit-app-region: no-drag;
}

/* perhaps move some items out of way for the traffic light */
header div:first-child {
  margin-left: 100px;
  margin-top: 25px;
}
```

```sh
web2desk http://google.com --inject site.css --title-bar-style 'hiddenInset'
```

#### [tray]

```
--tray [start-in-tray]
```

_[New in 7.5.0]_ Application will stay as an icon in the system tray. Prevents application from being closed from clicking the window close button.

When the optional argument `start-in-tray` is provided, i.e. the application is started using `--tray start-in-tray`, the main window will not be shown on first start.

Limitation: when creating a macOS app using option `--tray`, from a non-macOS build machine, the tray icon (in the menu bar) will be invisible.

#### [width]

```
--width <value>
```

Width of the packaged application, defaults to `1280px`.

#### [x]

```
--x <value>
```

X location of the packaged application window.

#### [y]

```
--y <value>
```

_[New in 7.6.0]_ Y location of the packaged application window.

#### [zoom]

```
--zoom <value>
```

_[New in 7.6.0]_ Sets a default zoom factor to be used when the app is opened, defaults to `1.0`.

### Internal Browser Options

#### [file-download-options]

```
--file-download-options <json-string>
```

_[New in 7.6.0]_ A JSON string of key/value pairs to be set as file download options. See [electron-dl](https://github.com/sindresorhus/electron-dl) for available options.

Example:

```bash
web2desk <your-website> --file-download-options '{"saveAs": true}'
```

#### [global-shortcuts]

```
--global-shortcuts shortcuts.json
```

_[New in 7.6.9]_ Register global shortcuts which will trigger input events like key presses or pointer events in the application.

You may define multiple global shortcuts which can trigger a series of input events. It has the following structure:

```js
[
  {
    // Key is passed as first argument to globalShortcut.register
    key: 'CommandOrControl+Shift+Z',
    // The input events exactly match the event config in Electron for contents.sendInputEvent(event)
    inputEvents: [
      {
        // Available event types: mouseDown, mouseUp, mouseEnter, mouseLeave, contextMenu, mouseWheel, mouseMove, keyDown, keyUp or char
        type: 'keyDown',
        // Further config depends on your event type. See docs at: https://github.com/electron/electron/blob/master/docs/api/web-contents.md#contentssendinputeventevent
        keyCode: 'Space',
      },
    ],
  },
];
```

_Note regarding modifier keys:_ If you want to trigger key events which include a modifier (Ctrl, Shift,...), you need to keyDown the modifier key first, then keyDown the actual key _including_ the modifier key as modifier property and then keyUp both keys again. No idea what this means? See the example for `MediaPreviousTrack` below! For more details, please see the Electron documentation:

- List of available keys: https://github.com/electron/electron/blob/master/docs/api/accelerator.md
- Details about how to create input event objects: https://github.com/electron/electron/blob/master/docs/api/web-contents.md#contentssendinputeventevent

_Note about Global Shortcuts on macOS_

On MacOS 10.14+, if you have set a global shortcut that includes a Media key, the user will need to be prompted for permissions to enable these keys in System Preferences > Security & Privacy > Accessibility.

Example `shortcuts.json` for `https://deezer.com` & `https://soundcloud.com` to get your play/pause/previous/next media keys working:

```json
[
  {
    "key": "MediaPlayPause",
    "inputEvents": [
      {
        "type": "keyDown",
        "keyCode": "Space"
      }
    ]
  },
  {
    "key": "MediaPreviousTrack",
    "inputEvents": [
      {
        "type": "keyDown",
        "keyCode": "Shift"
      },
      {
        "type": "keyDown",
        "keyCode": "Left",
        "modifiers": ["shift"]
      },
      {
        "type": "keyUp",
        "keyCode": "Left",
        "modifiers": ["shift"]
      },
      {
        "type": "keyUp",
        "keyCode": "Shift"
      }
    ]
  },
  {
    "key": "MediaNextTrack",
    "inputEvents": [
      {
        "type": "keyDown",
        "keyCode": "Shift"
      },
      {
        "type": "keyDown",
        "keyCode": "Right",
        "modifiers": ["shift"]
      },
      {
        "type": "keyUp",
        "keyCode": "Right",
        "modifiers": ["shift"]
      },
      {
        "type": "keyUp",
        "keyCode": "Shift"
      }
    ]
  }
]
```

#### [inject]

```
--inject <value>
```

Allows you to inject JavaScript or CSS files. This command can be repeated multiple times to inject multiple files.

_Note about JS injection:_ injected JS is loaded _after_ `DOMContentLoaded`, so you can assume the DOM is complete & available.

Electron 32 removed the nonstandard `File.path` property. An injected website
script can use browser file APIs. A trusted custom preload can use
[`webUtils.getPathForFile(file)`](https://www.electronjs.org/docs/latest/api/web-utils#webutilsgetpathforfilefile)
when it needs the local path of a file the user selected.

_Note about CSS injection:_ to override existing CSS rules, you need to use the `!important` CSS keyword. Example: `#id_to_hide { display: none !important; }` , not just `#id_to_hide { display: none; }` .

Example:

```bash
web2desk http://google.com --inject ./some-js-injection.js --inject ./some-css-injection.css ~/Desktop
```

#### [lang]

```
--lang <value>
```

Set the language or locale to render the web site as (e.g., "fr", "en-US", "es", etc.)

#### [user-agent]

```
-u, --user-agent <value>
```

Set the user agent to run the created app with. Use `--user-agent-honest` to use the true Electron user agent.

_[New in 44.0.0]_ The following short codes are also supported to generate a user agent: `edge`, `firefox`, `safari`.

- `edge` will generate a Microsoft Edge user agent matching the Chrome version of Electron being used
- `firefox` will generate a Mozilla Firefox user agent matching the latest stable release of that browser
- `safari` will generate an Apple Safari user agent matching the latest stable release of that browser

#### [user-agent-honest]

```
--user-agent-honest, --honest
```

By default, Web2Desk uses a preset user agent string for your OS and masquerades as a regular Google Chrome browser, so that for some sites, it will not say that the current browser is unsupported.

If this flag is passed, it will not override the user agent, and use Electron's default generated one for your app.

### Internal Browser Cache Options

#### [clear-cache]

```
--clear-cache
```

_[New in 7.6.11]_ Prevents the application from preserving cache between launches.

#### [disk-cache-size]

```
--disk-cache-size <value>
```

_[New in 7.4.1]_ Forces the maximum disk space to be used by the disk cache. Value is given in bytes.

### URL Handling Options

#### [block-external-urls]

```
--block-external-urls
```

Forbid navigation to URLs not considered "internal" (see '--internal-urls'). Instead of opening in an external browser, attempts to navigate to external URLs will be blocked, and an error message will be shown. Default: false

Example:

```bash
web2desk https://google.com --internal-urls ".*?\.google\.*?" --block-external-urls
```

Blocks navigation to any URLs except Google and its subdomains.

#### [internal-urls]

```
--internal-urls <regex>
```

Regular expression of URLs to consider "internal" while following a hyperlink.
Internal URLs will open in Web2Desk, other URLs will open in your preferred browser.

Defaults to view as "internal" two URLs that share the same base domain,
once stripped of `www.`. For example, by default,

- URLs from/to `foo.com`, `app.foo.com`, `www.foo.com` are considered internal.
- URLs from/to `abc.com` and `xyz.com` are considered external.

Example of `--internal-urls` causing all links to Google to be considered internal:

```bash
web2desk https://google.com --internal-urls ".*?\.google\.*?"
```

To turn off base domain matching, use [`--strict-internal-urls`](#strict-internal-urls).  Or, if you never expect Web2Desk to open an "external" page in your OS browser,

```bash
web2desk https://google.com --internal-urls ".*?"
```

##### Internal Login Pages

_[New in 43.0.0]_ Finally, URLs for known login pages
are considered internal. This does not replace `internal-urls`, it complements
it, and happens _before_ your `internal-urls` rule is applied. So, if you
already set the flag to let such auth pages open internally, you don't need to
change it but it might be unnecessary.

Current known internal login pages:

- `amazon.com/signin`
- `appleid.apple.com/auth/authorize`
- `id.atlassian.com` , `auth.atlassian.com`
- `facebook.com/login`
- `github.com/login` , `github.com/session`
- `accounts.google.com` , `mail.google.com/accounts/SetOSID`
- `linkedin.com/uas/login`
- `login.live.com` , `login.microsoftonline.com`
- `okta.com`
- `twitter.com/oauth/authenticate`
- `workspaceair.com`
- `securid.com`

Note: While .com is specified, for most of these we try to match even on non-US
based domains such as `.co.uk` as well

If you think this list is missing a login page that you think should be internal, feel free to submit an [issue](https://github.com/bjesuiter/web2desk/issues/new?assignees=&labels=bug&template=bug_report.md&title=[New%20internal%20login%20page%20request]%20Your%20login%20page%20here) or even better a pull request!

#### [strict-internal-urls]

```
--strict-internal-urls
```

Disables base domain matching when determining if a link is internal.  Only the `--internal-urls` regex and login pages will be matched against, so `app.foo.com` will be external to `www.foo.com` unless it matches the `--internal-urls` regex.


#### [proxy-rules]

```
--proxy-rules <value>
```

_[New in 7.7.1]_ See [Electron proxyRules](https://electronjs.org/docs/api/session?q=proxy#sessetproxyconfig-callback) for more details.

Example:

```bash
web2desk https://google.com --proxy-rules http://127.0.0.1:1080
```

### Auth Options

#### OAuth redirects in Electron 45

Electron 45 separates an opener and a popup when their renderer sandbox
settings differ. In that case `window.open()` returns `null`, and the popup
has no `window.opener`. Web2Desk applies the app's sandbox policy to the main
window and its internal popups, including those that start with `about:blank`
on macOS. Chromium still honors website opener policies and `noopener`.

If you control the login flow, navigate the current window to the authorization
endpoint. Include that endpoint in the app's internal URL policy and use a
redirect URI on the app's origin. Validate the OAuth `state` in the same window
before accepting the callback. This flow does not need a popup or an opener.

#### [[basic-auth-username] and [basic-auth-password]]

```
--basic-auth-username <value> --basic-auth-password <value>
```

_[New in 7.5.0]_ Set basic http(s) auth via the command line to have the app automatically log you in to a protected site. Both fields are required if one is set.

### Graphics Options

Screen sharing uses the browser's `getDisplayMedia()` flow and requires a user
gesture. When the Wayland portal provides a picker, Web2Desk uses its result.
Otherwise the app asks the user to select a screen or window in a native dialog.

#### [disable-gpu]

```
--disable-gpu
```

_[New in 7.6.2]_ Disable hardware acceleration for the packaged application.

#### [enable-es3-apis]

```
--enable-es3-apis
```

_[New in 7.4.1]_ Passes the enable-es3-apis flag to the Chrome engine, to force the activation of WebGl 2.0.

#### [ignore-gpu-blacklist]

```
--ignore-gpu-blacklist
```

_[New in 7.4.1]_ Passes the ignore-gpu-blacklist flag to the Chrome engine, to allow for WebGl apps to work on non supported graphics cards.

### (In)Security Options

#### [disable-old-build-warning-yesiknowitisinsecure]

Disables the warning shown when opening a Web2Desk app made a long time ago, using an old and probably insecure Electron. Web2Desk uses the Chrome browser (through Electron), and remaining on an old version is A. performance sub-optimal and B. dangerous.

However, there are legitimate use cases to disable such a warning. For example, if you are using Web2Desk to ship a kiosk app exposing an internal site (over which you have control). Under those circumstances, it is reasonable to disable this warning that you definitely don't want end-users to see.

More description about the options for `web2desk` can be found at the above [section](#command-line).

#### [ignore-certificate]

```
--ignore-certificate
```

Forces the packaged app to ignore certificate errors.

#### [insecure]

```
--insecure
```

Forces the packaged app to ignore web security errors, such as [Mixed Content](https://developer.mozilla.org/en-US/docs/Security/Mixed_content) errors when receiving HTTP content on a HTTPS site.

#### [no-sandbox]

```bash
web2desk https://example.com/ --no-sandbox
```

Web2Desk enables Chromium's renderer sandbox for website windows by default,
including when upgrading an app whose configuration predates this option.
`--no-sandbox` disables it for the generated app's main website window,
Web2Desk tabs, and direct internal popups that Web2Desk opens for that window.
In this mode, Web2Desk keeps navigations on the configured origin or an HTTP(S)
URL explicitly matched by `--internal-urls`. `--strict-internal-urls` limits the
default match to the configured URL. List any separate OAuth provider origin
that needs to open inside the app. A launch-time URL override uses the same
policy and keeps the packaged origin as the reference for later requests.

The API equivalent is `noSandbox: true`. An upgrade retains the saved choice
unless you pass `--sandbox`, `--no-sandbox`, or an explicit `noSandbox` boolean
through the API. Generic BrowserWindow preferences cannot override that choice.
Use `--no-sandbox` on the **Web2Desk build command**. The generated executable
rejects Chromium's process-wide switch of the same name.

Disabling the renderer sandbox removes an operating-system isolation boundary
and increases the impact of a compromised renderer. Use it only for sites you
trust when you need the compatibility change. Web Security and context isolation
stay enabled in this mode, and websites lack Node integration. The independent
legacy `--insecure` option still applies when the renderer sandbox is enabled.

In Electron 45, a directly opened internal popup can retain its opener when
both renderers have the same sandbox policy and website headers allow it.
This also applies to internal macOS popups that start with `about:blank`.
See [OAuth redirects in Electron 45](#oauth-redirects-in-electron-45).

### Platform Specific Options

#### [app-copyright]

```
--app-copyright <value>
```

_[New in 7.5.0]_ The human-readable copyright line for the app. Maps to the `LegalCopyright` metadata property on Windows, and `NSHumanReadableCopyright` on OS X.

#### [app-version]

```
--app-version <value>
```

_[New in 7.5.0]_ (macOS and Windows only) The release version of the application. By default the `version` property in the `package.json` is used but it can be overridden with this argument. If neither are provided, the version of Electron will be used. Maps to the `ProductVersion` metadata property on Windows, and `CFBundleShortVersionString` on OS X.

#### [bounce]

```
--bounce
```

_[New in 7.6.2]_ (macOS only) When the counter increases, the dock icon will bounce for one second. This only works if the `--counter` option is active.

#### [build-version]

```
--build-version <value>
```

_[New in 7.5.0]_ (macOS and Windows only) The build version of the application. Maps to the `FileVersion` metadata property on Windows, and `CFBundleVersion` on OS X.

#### [counter]

```
--counter
```

(macOS only) Use a counter that persists even with window focus for the application badge for sites that use an "(X)" format counter in the page title (i.e. Gmail).

#### [darwin-dark-mode-support]

```
--darwin-dark-mode-support
```

(macOS only) Enables Dark Mode support on macOS versions supported by the
selected Electron runtime. Dark Mode first appeared in macOS 10.14.

#### [fast-quit]

```
-f, --fast-quit
```

(macOS only) Specifies to quit the app after closing all windows, defaults to false.

#### [win32metadata]

```
--win32metadata <json-string>
```

Pass a JSON object to embed application metadata in the Windows executable.

```bash
web2desk https://example.com/ --platform windows \
  --win32metadata '{"ProductName":"Example","InternalName":"Example","FileDescription":"Example app"}'
```

### Debug Options

#### [crash-reporter]

```
--crash-reporter <value>
```

Enables crash reporting and set the URL to submit crash reports to

Example:

```bash
web2desk http://google.com --crash-reporter https://electron-crash-reporter.appspot.com/PROJECT_ID/create/
```

#### [verbose]

```
--verbose
```

Shows detailed logs in the console.

#### [quiet]

```
--quiet
```

Suppress all log output. If both `verbose` and `quiet` are passed to the CLI, `verbose` will take precedence.

### Flash Options (DEPRECATED)

#### [flash] and [flash-path] (DEPRECATED)

_DEPRECATED as of 2021-03-10, will be removed at some point_: There's nothing Web2Desk can do to stop this treadmill, so here it goes.
Flash is triply dead upstream: at Adobe, in Chrome, and now in Electron.
Web2Desk 43.0.0 was just released, and defaults to Electron 12, which
[removes support for Flash](https://www.electronjs.org/blog/electron-12-0#breaking-changes):

> Removed Flash support: Chromium has removed support for Flash, which was also
> removed in Electron 12. See [Chromium's Flash Roadmap](https://www.chromium.org/flash-roadmap).

Your best bet now is on [Ruffle, "a Flash Player emulator built in Rust"](https://ruffle.rs/).
It's usable to play `.swf`s, and that's [what Archive.org does](https://blog.archive.org/2020/11/19/flash-animations-live-forever-at-the-internet-archive/).
It's an emulator, so it's not the real perfect deal, but it already works well
for many swfs, and will get better with time.

You _might_ still be able to use Web2Desk's existing Flash flags while they work,
by adding a `--electron-version 11.3.0` to your flags, but it's only downhill
from here and our Flash flags will be removed at some point in the future,
when maintaining compatibility with old Electrons becomes impossible.

```
--flash
```

If `--flash` is specified, Web2Desk will automatically try to determine the
location of your Google Chrome flash binary. Take note that the version of Chrome
on your computer should be the same as the version used by the version of Electron
for the packaged package.

Note that if this flag is specified, the `--insecure` flag will be added automatically,
to prevent Mixed Content errors on sites such as [Twitch.tv](https://www.twitch.tv/).

```
--flash-path <value>
```

You can also specify the path to the Chrome flash plugin directly with this flag.
The path can be found at [chrome://plugins](chrome://plugins), under
`Adobe Flash Player` > `Location`. This flag automatically enables the `--flash` flag.

## Programmatic API

Install with `npm install web2desk`. The named export `buildWeb2DeskApp` returns
a promise that resolves to the output directory or rejects on failure. Use
camelCase option names and pass the URL and destination as `targetUrl` and `out`.

```js
import { buildWeb2DeskApp } from 'web2desk';

const directory = await buildWeb2DeskApp({
  name: 'Example',
  targetUrl: 'https://example.com',
  out: './build',
  platform: 'darwin',
  arch: 'arm64',
  lang: 'de-DE',
});
console.log(directory);
```

To upgrade an installed app in place, pass its path and enable overwriting.

```js
await buildWeb2DeskApp({ upgrade: '/Applications/Example.app', overwrite: true });
```

TypeScript users can import `type BuildOptions` from `web2desk`. In CommonJS,
use `const { buildWeb2DeskApp } = require('web2desk')`. The callback API
remains available as `require('web2desk').default(options, callback)`.

## Accessing The Electron Session

JavaScript supplied with `--inject` runs in the website's main world and can
use normal browser APIs. For example, it can read the website DOM, register
listeners, and set values on `window`. It has no Node `require` or Electron IPC,
including the previous `session-interaction` channel. Rebuild injected scripts
that used those APIs around browser APIs or a supported Web2Desk option.
