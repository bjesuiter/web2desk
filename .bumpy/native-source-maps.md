---
"web2desk": patch
---

Use native source maps for CLI stack traces. Generated apps omit source maps by default. Pass `--source-maps` to include Electron main process mappings for a debug build. Importing the library leaves the caller's stack trace settings unchanged. Custom Electron runtimes without native support keep JavaScript stack traces.
