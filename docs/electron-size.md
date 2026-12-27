# Electron size on macOS arm64

Web2Desk at 955b9a1 and the locale filter change, Electron 45.8.1, https://bgf.center, name IGR, de-DE. Both builds used the default icon selection and omitted debug maps. Sizes in bytes are nested, so do not add them.

| Component | All languages | Filtered | Saved |
| --- | ---: | ---: | ---: |
| Electron Framework Mach-O | 208,335,440 | 208,335,440 | 0 |
| Electron Framework.framework | 262,925,312 | 254,973,276 | 7,952,036 |
| Installed .app (logical) | 265,312,725 | 257,360,689 | 7,952,036 |
| ZIP of .app | 123,444,322 | 120,982,711 | 2,461,611 |

For 16 independent IGR copies this projects to 127,232,576 bytes saved installed and 39,385,776 bytes across separate ZIPs. Actual icons, build dates, filesystem allocation and shared blocks can change the totals.

The filter reduced 220 framework localization directories to 12, including German, English and their variants. It runs after extraction, before signing. The Mach-O files compared identical with `cmp`. The main framework executable accounts for about 79% of the original app. Locale filtering cannot shrink compiled code or the initial Electron download. A custom Electron build would need separate compatibility and security update validation. Graphics fallback libraries, codecs, ICU, sandbox and checksum verification remain intact.

## Reproduce

From a configured checkout with the pinned Rust and WASM tools, use fresh paths and Python 3.10+ on a Unix host.

```sh
bun install --frozen-lockfile
bunx vp run build
out=$(mktemp -d)
set -- --name IGR --platform darwin --arch arm64 --lang de-DE https://bgf.center
node dist/cli/lib/cli.js "$@" "$out/before"
node dist/cli/lib/cli.js "$@" "$out/after" --electron-locales de-DE
for variant in before after; do
  python3 tools/measure-macos.py "$out/$variant/IGR-darwin-arm64/IGR.app" "$out/$variant.zip"
done
```

The script sums regular file sizes and symlink target lengths, excludes directory metadata and writes a sorted ZIP with DEFLATE level 6 and symlinks preserved. It measures the app alone. This is a comparison archive, not a signed release workflow.

## Verification limits

Linux x64, Node 26.13.1, Python 3.15.2. Rust was unavailable. For both builds we ran `bunx vp run build-app` and staged assets using a temporary copy of `tools/project-files.ts` omitting the ICNS WASM decoder and its notices (lines 115–120 at the base commit). No custom ICNS input was used. The full release build was not tested.

A filtered Linux x64 build launched under Xvfb with the sandbox enabled. The local DevTools target reported https://bgf.center/ and title InfoCenter. A separate API build retained de.pak, en-GB.pak and en-US.pak. No macOS execution, signing, notarization, native UI language check, Windows launch or authenticated site workflow was tested. Before deployment, sign and launch on Apple Silicon and check German dialogs and English fallback.
