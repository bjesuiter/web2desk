---
"web2desk": major
---

Import `buildWeb2DeskApp` and the TypeScript type `BuildOptions` from `web2desk`. The callback API remains available through the CommonJS default export. Switch scripts to the new builder name and use public package exports instead of internal paths. The CLI now reports failed builds with a nonzero exit code.

Use `WEB2DESK_APPS_DIR` for the default CLI output directory. New apps store their settings in `web2desk.json`.
