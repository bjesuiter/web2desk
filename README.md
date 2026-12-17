# Web2Desk

Web2Desk turns websites into desktop apps for macOS, Linux, and Windows. It
packages each app with [Electron](https://www.electronjs.org/), detects a name
and icon from the site when possible, and supports custom JavaScript and CSS.

![Example of a wrapped web app in the macOS Dock](.github/dock-screenshot.png)

## Use the CLI

Run the Web2Desk prerelease on demand with Vite+, pnpm, or npm. Each command
fetches the package without adding it to your project. Use the `@rc` tag to
select the prerelease.

```bash
# Vite+
vpx web2desk@rc --version
vpx web2desk@rc https://web.whatsapp.com/

# pnpm
pnpm dlx web2desk@rc --version
pnpm dlx web2desk@rc https://web.whatsapp.com/

# npm
npx --yes web2desk@rc --version
npx --yes web2desk@rc https://web.whatsapp.com/
```

The CLI requires [Node.js](https://nodejs.org/) 24.24.0 or later and npm
11.21.3 or later. To run it from a checkout, follow the
[source build instructions](HACKING.md#setup), then run
`node dist/cli/lib/cli.js https://web.whatsapp.com/`.

The CLI defaults to the OS and architecture of the running Node process. For
example, with native Node on Apple Silicon it creates a macOS ARM64 app. Use
`--platform` and `--arch` to choose another target. Use `--name` or `--icon` to
override what Web2Desk finds on the site.

Web2Desk handles [icon conversion](API.md#icon) in the CLI. Windows upgrades
read version and copyright information directly from the existing executable
on all supported hosts.

## Script builds with Node.js or Bun

Install the prerelease in your project with `npm install web2desk@rc` or
`bun add web2desk@rc`.

```js
import { buildWeb2DeskApp } from 'web2desk';

const directory = await buildWeb2DeskApp({
  name: 'Example',
  targetUrl: 'https://example.com',
  out: './build',
});
```

See the [programmatic API](API.md#programmatic-api) for TypeScript options,
CommonJS usage and in-place upgrades.

## Build a Windows x64 app with Docker

Build the image from the repository root. On Apple
Silicon, use a Docker setup that can run Linux amd64 containers.

```bash
docker build --platform linux/amd64 -t web2desk-local:windows-x64 .
mkdir -p web2desk-out
docker run --rm --platform linux/amd64 \
  --mount "type=bind,source=$PWD/web2desk-out,target=/out" \
  web2desk-local:windows-x64 \
  --platform windows --arch x64 --name ExampleApp https://example.com/ /out
```

On the host, the app is in `web2desk-out/ExampleApp-win32-x64/`. Copy the whole
folder to Windows and run `ExampleApp.exe`.

To use your own icon, put `icon.png` in an `icons` directory in the checkout.
Mount the directory read-only and pass the icon path to `--icon`.

```bash
docker run --rm --platform linux/amd64 \
  --mount "type=bind,source=$PWD/web2desk-out,target=/out" \
  --mount "type=bind,source=$PWD/icons,target=/icons,readonly" \
  web2desk-local:windows-x64 \
  --platform windows --arch x64 --name ExampleApp --icon /icons/icon.png \
  https://example.com/ /out
```

## Help and development

- [CLI options](API.md), also available via `web2desk --help`
- [Community recipes for individual sites](CATALOG.md)
- [Report a bug or request a feature](https://github.com/bjesuiter/web2desk/issues)
- [Build and development guide](HACKING.md)
- [Contributing](.github/CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

Web2Desk is a fork of [Nativefier](https://github.com/nativefier/nativefier),
originally created by Goh Jia Hao. It is licensed under the [MIT License](LICENSE.md).
