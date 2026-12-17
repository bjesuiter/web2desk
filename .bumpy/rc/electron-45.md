---
"web2desk": major
---

**[BREAKING]** Update the default runtime to Electron 45.7.0. Generated macOS apps require macOS 13 or later. The default runtime no longer ships 32-bit Windows (`ia32`) or Linux (`armv7l`) builds. Use a 64-bit target or explicitly pin a legacy Electron runtime for a supported 32-bit target. Close the app and back up its full profile before upgrading. Very old cookie profiles may need intermediate Electron versions to preserve sign-ins. See the [runtime and profile upgrade guide](https://github.com/bjesuiter/web2desk/blob/main/API.md#upgrading-very-old-cookie-profiles).
