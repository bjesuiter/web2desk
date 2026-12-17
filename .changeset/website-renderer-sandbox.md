---
"web2desk": major
---

**[BREAKING]** Enable Chromium renderer sandboxing for new apps and upgrades without a saved sandbox choice. If a trusted site needs the compatibility exception, pass `--no-sandbox` to the Web2Desk build command or set `noSandbox: true` in the JavaScript API. Upgrades keep a saved opt-out. Pass `--sandbox` to restore the default. JavaScript injects run in the website context and can still use the DOM, with Node and session IPC access removed. See the [sandbox options](https://github.com/bjesuiter/web2desk/blob/main/API.md#no-sandbox).
