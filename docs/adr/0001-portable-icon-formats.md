# Portable icon formats

## Status

Accepted.

## Context

The formats Web2Desk can convert today depend on the image tools installed on the build host. An explicit format list gives `--icon` a consistent contract across hosts and bounds the first portable implementation.

## Decision

Accept these formats for `--icon`:

| Format | File extensions |
| --- | --- |
| PNG | `.png` |
| ICO | `.ico` |
| ICNS | `.icns` |
| JPEG | `.jpg`, `.jpeg` |
| JPEG XL | `.jxl` |
| Static WebP | `.webp` |

Reject animated WebP with a diagnostic that tells the user to supply a static image. Reject it before choosing or converting any animation frame. The first portable implementation excludes SVG, GIF, BMP, and TIFF as input formats.

When converting a multi-image ICO, use the representation with the largest pixel area as the source for more detail. Downscale it when the output requires smaller dimensions. When an ICO is already suitable for Windows output, copy it unchanged to preserve all representations.

Produce these icon assets:

| Target or use | Output |
| --- | --- |
| Windows app icon | Multi-size ICO |
| macOS Finder and Dock icon | ICNS |
| Linux app icon | PNG |
| macOS tray icon | PNG |

## Consequences

Users with artwork outside the accepted input list need to convert it to a supported format before passing it to `--icon`.
