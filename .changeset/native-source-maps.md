---
"web2desk": patch
---

Use native source maps for CLI and Electron main process stack traces. Importing the library leaves the caller's stack trace settings unchanged. Custom Electron runtimes without native support keep JavaScript stack traces.
