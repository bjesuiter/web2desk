# Development Guide

Welcome, soon-to-be contributor 🙂! This document sums up
what you need to know to get started hacking on Web2Desk.

## Guidelines

1. **Before starting work on a huge change, gauge the interest**
   of community & maintainers through a GitHub issue. For big changes,
   create a **[RFC](https://en.wikipedia.org/wiki/Request_for_Comments)**
   issue to enable a good peer review.

2. Do your best to **avoid adding new Web2Desk command-line options**.
   If a new option is inevitable for what you want to do, sure,
   but as much as possible try to see if you change works without.
   Web2Desk already has a ton of them, making it hard to use.

3. Do your best to **limit breaking changes**.
   Only introduce breaking changes when necessary, when required by deps, or when
   not breaking would be unreasonable. When you can, support the old thing forever.
   For example, keep maintaining old flags; to "replace" an flag you want to replace
   with a better version, you should keep honoring the old flag, and massage it
   to pass parameters to the new flag, maybe using a wrapper/adapter.
   Yes, our code will get a tiny bit uglier than it could have been with a hard
   breaking change, but that would be to ignore our users.
   Introducing breaking changes willy nilly is a comfort to us developers, but is
   disrespectful to end users who must constantly bend to the flow of breaking changes
   pushed by _all their software_ who think it's "just one breaking change".
   See [Rich Hickey - Spec-ulation](https://www.youtube.com/watch?v=oyLBGkS5ICk).

4. **Avoid adding npm dependencies**. Each new dep is a complexity & security liability.
   You might be thinking your extra dep is _"just a little extra dep"_, and maybe
   you found one that is high-quality & dependency-less. Still, it's an extra dep,
   and over the life of Web2Desk we requested changes to _dozens_ of PRs to avoid
   "just a little extra dep". Without this constant attention, Web2Desk would be
   more bloated, less stable for users, more annoying to maintainers. Now, don't go
   rewriting zlib if you need a zlib dep, for sure use a dep. But if you can write a
   little helper function saving us a dep for a mundane task, go for the helper :) .
   Also, an in-tree helper will always be less complex than a dep, as inherently
   more tailored to our use case, and less complexity is good.

5. Use **types**, avoid `any`, write **tests**.

6. **Document for users** in `API.md`

7. **Document for other devs** in comments, jsdoc, commits, PRs.
   Say _why_ more than _what_, the _what_ is your code!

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

To rebuild:

```bash
vp run build
```

Vite+ caches the Electron bundle and standalone unit tests locally. TypeScript
compilation, workspace links, and staging run on each build. Use
`vp run --no-cache build` for a fresh bundle.

To run the local CLI from a built checkout:

```bash
vp exec node dist/cli/lib/cli.js --your-awesome-new-flag 'https://your-test-site.com'
```

Then run your Web2Desk app _through the command line too_ (to see logs & errors):

```bash
# Under Linux
./your-test-site-linux-x64/your-test-site

# Under Windows
your-test-site-win32-x64/your-test-site.exe

# Under macOS
./YourTestSite-darwin-x64/YourTestSite.app/Contents/MacOS/YourTestSite --verbose
```

## Linting & formatting

Install the global [Vite+ CLI](https://viteplus.dev/guide/global-cli).
CI pins its version in `.github/actions/setup-vite-plus/action.yml`.

- `vp run lint` runs Oxlint with tsrs type-aware rules and checks formatting
  with Oxfmt.
- `vp run lint:fix` applies safe lint fixes and formats the source.
- `vp run lint:format` runs only the formatter.
- `bun run knip` (or `vp run knip`) checks all workspaces for unused files,
  exports and dependencies after `bun install --frozen-lockfile`. No build is
  required. This optional check exits nonzero on findings. Check local callers
  before deleting a function whose export is unused.

Knip reads package scripts and Vite+/Vitest configs. `knip.json` adds source
entries for the published CLI, API and shared declarations, the compiled
Playwright test, Electron runtime assets and test mock, the Windows CI helper,
and the ICNS wrapper and fixture generator. The binary exceptions cover
Windows' `fltmc` and the Rust toolchain's `wasm-bindgen`, which generates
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
ICNS WASM files into the guest, installs dependencies with Vite+, runs the
Electron tests in the guest desktop session, then removes the clone. The command
returns the test exit status.

The VM run includes the native macOS keyboard shortcut tests for zoom and
history navigation. Peekaboo sends the chords to Electron in the guest desktop
session. The regular Playwright command skips these two tests.

To prepare the image on another host, create a Tart macOS guest named
`web2desk-playwright-v1`. Enable Remote Login and automatic desktop login for
the guest's `admin` account. Place the ARM64 Node and Bun binaries matching
`.node-version` and `packageManager` in the guest's `~/.local/bin`. If global
Vite+ is unavailable, the runner bootstraps the pinned version in the clone.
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

### Deps: major-upgrading Electron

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

### Deps updates

It is important to stay afloat of dependencies upgrades.
In packages ecosystems like npm, there's only one way: forward.
The best time to do package upgrades is now / progressively, because:

1. Slacking on doing these upgrades means you stay behind, and it becomes
   risky to do them. Upgrading a woefully out-of-date dep from 3.x to 9.x is
   scarier than 3.x to 4.x, release, then 4.x to 5.x, release, etc... to 9.x.

2. Also, dependencies applying security patches to old major versions are rare
   in npm. So, by slacking on upgrades, it becomes more and more probable that
   we get impacted by a vulnerability. And when this happens, it then becomes
   urgent & stressful to A. fix the vulnerability, B. do the required major upgrades.

So: do upgrade CLI & App deps regularly! Our release script will remind you about it.

### Updating dependencies

The root `bun.lock` records dependencies for the CLI and the Electron app.
Run `vp outdated --recursive` to check the workspaces. Use `vp update` in the
package you want to update, then commit changes to the lockfile. Keep the Bun
image in `Dockerfile` in sync with `packageManager`, and the Vite+ version in the
Docker bootstrap and CI setup in sync with the root dev dependency.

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

These are the guidelines we (try to) follow when triaging [issues](https://github.com/bjesuiter/web2desk/issues):

1. Do your best to conciliate **empathy & efficiency, and keep your cool**.
   It’s not always easy 😄😬😭🤬. Get away from triaging if you feel grouchy.

2. **Rename** issues. Most issues are badly named, with titles ranging from
   unclear to flat out wrong. A good backlog is a backlog of issues with clear
   concise titles, understandable with only the title after you read them once.
   Rename and clarify.

3. **Ask for clarification & details** when needed, and add a `need-info` label.

   1. In particular, if the issue isn’t reproducible (e.g. a non-trivial bug
      happening on an internal site), express that we can’t work without a
      repro scenario, and flag as `need-info`.

4. **Label** issues with _category/sorting_ labels (e.g. `mac` / `linux` / `windows`,
   `bug` / `feature-request` ...) and _status_ labels (e.g. `upstream`, `wontfix`,
   `need-info`, `cannot-reproduce`).

5. **Close if needed, but not too much**. We _do_ want to close what deserves it,
   but closing _too_ ruthlessly frustrates and disappoints users, and does us a
   disservice of not having a clear honest backlog available to us & users. So,

   1. When in doubt, leave issues open and triaged as `bug` / `feature-request`.
      It’s okay, reaching 0 open issues is _not_ an objective. Or if it is,
      it deserves to be a development objective, not a triage one.
   2. That being said, do close what’s `upstream`, with a kind message.
   3. Also do close bugs that have been `need-info` or `cannot-reproduce` for
      too long (weeks / months), with a kind message explaining we’re okay to
      re-open if the requested info / scenario is provided.
   4. Finally, carefully close issues we do not want to address, e.g. requests
      going against project goals, or bugs & feature requests that are so niche
      or far-fetched that there’s zero chance of ever seeing them addressed.
      But if in doubt, remain at point 1. above: leave open, renamed, labelled.

6. **Close duplicates issues** and link to the original issue.

   1. To be able to notice dups implies you must know the backlog (one more
      reason to keep it tidy and palatable). Once in a blue moon, do a
      "full pass" of the whole backlog from beginning to end, you’ll often
      find lots of now-irrelevant bugs, and duplicates.

7. **Use [GitHub saved replies](https://github.com/settings/replies)** to
   automate asking for info and being nice on closing as noanswer / stale-needinfo.

8. **Transform findings stemming from issues discussion** into documentation
   (chiefly, [CATALOG.md](CATALOG.md) & [API.md](API.md)), or into code comments.

9. **Don’t scold authors of lame "+1" comments**, this only adds to the noise
   you’re trying to avoid. Instead, hide useless comments as `Off-topic`.
   From personal experience, users do understand this signal, and such hidden
   comments do avoid an avalanche of extra "+1" comments.

   1. There are shades of lame. A literal `"+1"` comment is frankly useless and
      is worth hiding. But a comment like `"same for me on Windows"` at least
      brings an extra bit of information, so can remain visible.

   2. In a perfect world, GitHub would let us add a note when hiding comments to
      express _"Please use a 👍 reaction on the issue to vote for it instead of_
      _posting a +1 comment"_. In a perfecter world, GitHub would use their AI
      skillz to automatically detect such comments, discourage them and nudge
      towards a 👍 reaction. We’re not there yet, so “hidden as off-topic” will do.

10. **Don’t let yourself be abused** by abrasive / entitled users. There are
    plenty of articles documenting open-source burnout and trolls-induced misery.
    Find an article that speaks to you, and point problematic users to it.
    I like [Brett Cannon - The social contract of open source](https://snarky.ca/the-social-contract-of-open-source/).
