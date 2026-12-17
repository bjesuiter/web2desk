# Development Guide

Start with [setup](#setup), then run the [checks](#linting--formatting) and
[tests](#tests). See [Contributing](.github/CONTRIBUTING.md) for bug reports
and pull requests.

## Guidelines

- Discuss large changes in a [GitHub issue](https://github.com/bjesuiter/web2desk/issues)
  before implementation. Check the [architecture decisions](docs/adr/README.md)
  for constraints.
- Try existing options before adding a CLI flag. When replacing a flag, keep
  the old spelling as an alias where possible so existing scripts keep working.
- Weigh new dependencies against their maintenance and security costs. Prefer
  a small local helper for simple tasks.
- Use explicit types, avoid `any`, and cover behavior changes with tests.
- Update the [API reference](API.md) for user-facing changes. Explain design
  decisions in comments or the pull request.

## Setup

First, clone the project:

```bash
git clone https://github.com/bjesuiter/web2desk.git
cd web2desk
```

Install [rustup](https://rustup.rs/) and the global
[Vite+ CLI](https://viteplus.dev/guide/global-cli). Set up the development
environment and install dependencies for the whole workspace:

```bash
vp env current
vp install --frozen-lockfile
vp run setup:icns-wasm
vp run build
```

`.node-version` selects Node for `vp env` and GitHub Actions. The root
`packageManager` field pins Bun, which `vp install` uses to install the workspace
from `bun.lock`. The install and build are separate commands.

The build produces the Electron template in `dist/electron/` and stages it in
`dist/cli/app/`. The release publishes `dist/cli/` to npm. TypeScript build
metadata and the unbundled Electron output go in `dist/intermediate/`.
The CLI and Electron share the options model in `apps/cli/shared/`.
With Bun's isolated linker, `vp run compile` links each unbundled output to
its workspace's `node_modules` before running TypeScript. These links support
local CLI and test runs. The npm tarball excludes `node_modules` and npm
installs the published CLI's dependencies for consumers.

The private `packages/icns-wasm/` workspace builds the ICNS decoder. The
setup command uses the workspace's pinned Rust toolchain and installs the
matching `wasm-bindgen` CLI. Each worktree builds the decoder on its first
build and reuses the outputs in the repository root's `dist/icns-wasm/`
while the build inputs are unchanged. Run `vp run clean` to remove those
outputs. The npm package includes the compiled decoder and runs without Rust.

Vite+ builds the Electron app and preload as CommonJS and caches both bundles
and standalone unit tests locally. TypeScript
compilation, workspace links, and staging run on each build. Use
`vp run --no-cache build` for a fresh bundle.

To run the local CLI from a built checkout:

```bash
vp exec node dist/cli/lib/cli.js --name Example https://example.com/ .
```

Launch the app from a terminal to see logs and errors. Use the directory
for your platform and architecture. These examples assume x64.

```bash
# Linux
./Example-linux-x64/Example

# Windows (PowerShell)
./Example-win32-x64/Example.exe

# macOS
./Example-darwin-x64/Example.app/Contents/MacOS/Example --verbose
```

## Linting & formatting

CI pins the Vite+ version in `.github/actions/setup-vite-plus/action.yml`.

- `vp check` (also `vp run lint`) checks formatting, lint rules and types.
  The root `vite.config.mjs` defines these checks, Vitest projects and build tasks.
  Use `vp run build` for the whole workspace, including the Electron bundle.
- Bun runs the repository TypeScript scripts. Use `vp exec tsc -p tsconfig.json`
  to check those scripts separately. The published CLI still runs on Node.js.
- `vp run lint:fix` applies safe lint fixes and formats the source.
- `vp run lint:format` runs only the formatter.
- `bun run knip` (or `vp run knip`) checks all workspaces for unused files,
  exports, dependencies and import cycles after `bun install --frozen-lockfile`. No build is
  required. This optional check exits nonzero on findings. Check local callers
  before deleting a function whose export is unused.
- `bun run knip:production` checks the shipped code without tests and build
  tools. A trailing `!` marks production entries in `knip.json`. Use
  `@internal` for functions that are used locally and exported only for tests.
  The regular check still verifies that tests use those exports.
- `bun run knip:strict` checks production imports against each workspace's
  direct dependencies. Only this check exempts Electron's built-in module
  in the app and the type-only `@electron/asar` import in the CLI.

Knip reads package scripts and Vite+/Vitest configs. `knip.json` adds source
entries for the published CLI, API and shared declarations, the compiled
Playwright test, Electron runtime assets and test mock, the Windows CI helper,
and the ICNS wrapper and fixture generator. The binary exceptions cover
Tart, bgproc, OpenJPEG, Windows' `fltmc` and the Rust toolchain's `wasm-bindgen`, which generates
`icns.js` alongside the staged wrapper.

Oxlint carries over the previous recommended and project rules where it
supports them. Oxfmt handles type annotation spacing. Oxlint has no direct
equivalent for ESLint's `typedef`, `no-octal`, and `no-dupe-args` rules.
The static login script keeps the unsafe-assignment rule disabled for its
DOM input access.

## Tests

- `vp run test` runs the full Vitest suite of unit and integration tests with coverage. CI uses the same command.
- `vp run test:unit` runs only the unit tests. `vp run test:integration` runs only the packaging and browser version tests.
- `vp run test:playwright` runs the separate Playwright Electron suite.
- `vp run test`, `vp run test:integration`, and `vp run test:playwright` build the package before running the suite.
- `vp run test:watch` watches unit and integration tests. `vp run test:watch:unit` watches just the unit tests. Vitest loads their TypeScript sources directly.
- `vp run test:withlog` enables trace logging. Set `LOGLEVEL` to choose another level.

For incremental local runs, use `vp run test:since-last-run`. It uses Vitest's
experimental `--since-last-run` flag. The first run records the files each test
suite loads in Vitest's local cache. Later runs use file modification times to
select affected suites and rerun any suites that failed last time. Use
`vp run test:since-last-run --clearCache` to reset the records. Run `vp run test`
before submitting a change for full coverage, including effects from packaged
assets or other files read outside Vitest's module loader.

See the [Vitest guide to affected tests](https://vitest.dev/guide/recipes/affected-tests).

### Run the Electron tests in a macOS VM

On an Apple Silicon Mac with [Tart](https://tart.run/quick-start/) and
`bgproc`, run:

```sh
vp run test:playwright:vm
```

The runner clones the local `web2desk-playwright-v1` image and boots it without
opening a window on the host. It copies the worktree sources and the host-built
ICNS WASM files into the guest, installs dependencies with Bun, runs the
Electron tests in the guest desktop session, then removes the clone. The command
returns the test exit status.

The VM run includes the native macOS keyboard shortcut tests for zoom and
history navigation. Peekaboo sends the chords to Electron in the guest desktop
session. The regular Playwright command skips these two tests.

To prepare the image on another host, create a Tart macOS guest named
`web2desk-playwright-v1`. Enable Remote Login and automatic desktop login for
the guest's `admin` account. Place the ARM64 Node and Bun binaries matching
`.node-version` and `packageManager` in the guest's `~/.local/bin`. The runner uses the workspace copy of Vite+ after installation.
Install the matching [Peekaboo app and CLI](https://github.com/openclaw/Peekaboo/releases)
in the guest. The runner uses `Peekaboo.app`, the `peekaboo` CLI on the guest's
PATH, and the app's default Bridge socket. Grant Accessibility to the app and
verify that the Bridge reports permission to synthesize events.

Generate a dedicated SSH key on the host:

```sh
vm_state="$HOME/.local/state/web2desk-playwright"
mkdir -m 700 -p "$vm_state"
ssh-keygen -t ed25519 -N '' -f "$vm_state/id_ed25519"
```

Add the resulting `id_ed25519.pub` to the guest's `~/.ssh/authorized_keys`.
Read the guest's `/etc/ssh/ssh_host_ed25519_key.pub` from its console. In the
host's `$vm_state/known_hosts`, write a line containing `web2desk-playwright`,
the key type and the public key. Shut down the guest before running the tests.

## Maintainers corner

### Upgrading Electron to a new major version

When a new major [Electron release](https://github.com/electron/electron/releases) occurs,

1. Wait a few weeks to let it stabilize. Never upgrade Web2Desk to a `.0.0`.
2. Thoroughly digest the new version's [breaking changes](https://www.electronjs.org/docs/breaking-changes)
   (also via the [Releases page](https://github.com/electron/electron/releases) and [the blog](https://www.electronjs.org/blog/), the content is different),
   grepping our codebase for every changed API.
   - If called for by the breaking changes, perform the necessary API changes
3. Bump
   - `apps/cli/src/constants.ts` / `DEFAULT_ELECTRON_VERSION` & `DEFAULT_CHROME_VERSION`
   - `package.json / devDeps / electron`
   - `apps/electron/package.json / devDeps / electron`
4. On Windows, macOS, Linux, test for regression and crashes:
   1. With `vp run test` and `vp run test:manual`
   2. With extra manual testing
5. When confident enough, release it in a regression-spelunking-friendly way:
   1. If `main` has unreleased commits, make a patch/minor release with them, but without the major Electron bump.
   2. Add a major bump file for the Electron bump. Use a bold **[BREAKING]** marker in the bump file summary to highlight it in the release notes.

### Updating dependencies

The root `bun.lock` records dependencies for the CLI and the Electron app.
Run `vp outdated --recursive` to check the workspaces. Use `vp update` in the
package you want to update, then commit changes to the lockfile. Keep the Bun
images in `Dockerfile` in sync with `packageManager` and the Vite+ version in
CI setup in sync with the root catalog.

### Bump files

For each user-facing change, run `vp run bumpy add` at the repository root.
Select `web2desk` for CLI and bundled Electron changes. Choose `patch` for a fix,
`minor` for a feature, or `major` for a breaking change. Write a summary for
users and commit the new `.bumpy/*.md` file with your change. Both private
workspaces are excluded from releases.

### Release

Web2Desk uses [Bumpy channels](https://github.com/dmno-dev/bumpy/blob/main/docs/prereleases.md).
Start the long-lived `next` branch from `main` once the migration has landed.
Target `next` with changes destined for the next RC. Keep the four migrated
notes in `.bumpy/rc/` for the first stable release. They already shipped in
RCs 1 and 2. The initial manifest baseline is `0.0.0` because Web2Desk has
yet to publish its first stable version.

| Branch | Read-only preview | npm and Docker channel |
| --- | --- | --- |
| `next` | `vp run bumpy status --channel rc` | `rc` |
| `main` | `vp run bumpy status` | `latest` |

1. On a clean, up-to-date checkout of the release branch, run the manual
   smoke test and review the preview. RC numbering uses npm's published
   versions. Finish publishing each RC before preparing another one.
2. Run `vp run changelog`. Review the summaries, version and staged diff.
   On `next`, Bumpy moves new files into `.bumpy/rc/`. The manifest and root
   changelog stay unchanged. On `main`, Bumpy consumes the entire cycle,
   updates the CLI version and lockfile, and writes the stable release notes
   to the root `CHANGELOG.md`.
3. Confirm to create the local commit and annotated `v<version>` tag.
   Ctrl+C at the final prompt leaves the diff staged. Verify the commit
   and tag, then use the push command printed by the script.
4. Publish a [GitHub Release](https://github.com/bjesuiter/web2desk/releases)
   for that tag. For RCs, use the new summaries and **mark it as a pre-release**.
   For stable releases, use the new changelog entry. The workflow tests and
   publishes `dist/cli/` with npm provenance, then pushes the Docker image
   under both the version tag and the channel. The RC version travels in
   the tag and is written only to the built package.
5. To promote an RC, merge `next` into `main` and follow steps 1–4 on `main`.
   Merge the stable release commit back into `next` before the next cycle.

Use the release script for versioning and GitHub Releases for publishing.
Running Bumpy's standalone publish command bypasses Web2Desk's staged build.

### Triage

1. Give each [issue](https://github.com/bjesuiter/web2desk/issues) a concise,
   descriptive title. Link duplicates to the original before closing them.
2. Follow the [triage labels](docs/agents/triage-labels.md). If a report lacks
   reproduction steps, ask for a minimal example and apply `needs-info`.
3. Leave uncertain cases open. When closing an upstream issue, an unsupported
   request, or a stale report, explain why and what would justify reopening it.
4. Keep comments that add evidence, such as a second affected platform. Hide
   votes without details as off-topic. Step away from heated exchanges.
5. Record reusable solutions in the [catalog](CATALOG.md), the
   [API reference](API.md), or code comments.
