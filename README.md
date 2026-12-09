# Web2Desk

Web2Desk turns websites into desktop apps for macOS, Linux, and Windows. It
packages each app with [Electron](https://www.electronjs.org/), detects a name
and icon from the site when possible, and supports custom JavaScript and CSS.

![Example of a wrapped web app in the macOS Dock](.github/dock-screenshot.png)

## Use the CLI

The first Web2Desk npm release is pending. Follow the
[source build instructions](HACKING.md#setup) and run the CLI from the checkout.

```bash
node dist/cli/lib/cli.js https://web.whatsapp.com/
```

Once the package is published, run `npx web2desk https://web.whatsapp.com/`
or install the command globally with `npm install -g web2desk`. The CLI
requires [Node.js](https://nodejs.org/) 24.22.3 or later and npm 11.19.1 or later.

The CLI defaults to the OS and architecture of the running Node process. For
example, with native Node on Apple Silicon it creates a macOS ARM64 app. Use
`--platform` and `--arch` to choose another target. Use `--name` or `--icon` to
override what Web2Desk finds on the site.

Some icon conversions use [ImageMagick](https://imagemagick.org/) (`convert`
and `identify`) or [GraphicsMagick](http://www.graphicsmagick.org/) (`gm`).
Packaging Windows apps from macOS or Linux can also require
[Wine](https://www.winehq.org/) to edit icons and metadata in the executable.

## Build a Windows x64 app with Docker

Build the image from the repository root. The image includes Wine and
ImageMagick. On Apple Silicon, use a Docker setup that can run Linux amd64
containers.

```bash
docker build --platform linux/amd64 -t web2desk-local:windows-x64 .
mkdir -p web2desk-out
docker run --rm --platform linux/amd64 \
  --mount "type=bind,source=$PWD/web2desk-out,target=/out" \
  web2desk-local:windows-x64 \
  --platform windows --arch x64 --name ExampleApp https://example.com/ /out
```

On the host, the app is in `web2desk-out/ExampleApp-win32-x64/`. Copy the whole
folder to Windows and run `ExampleApp.exe`. Wine runs inside the container
during packaging.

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
- [Changelog](CHANGELOG.md)

Web2Desk is a fork of [Nativefier](https://github.com/nativefier/nativefier),
originally created by Goh Jia Hao. It is licensed under the [MIT License](LICENSE.md).
