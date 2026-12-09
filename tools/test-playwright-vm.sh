#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."

image=web2desk-playwright-v1
state_dir="$HOME/.local/state/web2desk-playwright"

if [[ $(uname -sm) != 'Darwin arm64' ]]; then
  echo 'The Playwright VM requires an Apple Silicon Mac.' >&2
  exit 1
fi

command -v tart >/dev/null
command -v bgproc >/dev/null
if ! tart get "$image" >/dev/null 2>&1 ||
  [[ ! -r "$state_dir/id_ed25519" || ! -r "$state_dir/known_hosts" ]]; then
  echo "Set up $image and its SSH keys as described in HACKING.md." >&2
  exit 1
fi

icns_cache=$(node packages/icns-wasm/build.mjs)

clone="web2desk-playwright-$(uuidgen | tr '[:upper:]' '[:lower:]')"

cleanup() {
  local status=$?
  trap - EXIT
  if (( status != 0 )); then
    bgproc logs -n "$clone" --tail 20 >&2 || true
  fi
  tart stop --timeout 20 "$clone" >/dev/null 2>&1 || true
  bgproc stop -n "$clone" >/dev/null 2>&1 || true
  bgproc clean -n "$clone" >/dev/null 2>&1 || true
  if ! tart delete "$clone"; then
    echo "Could not delete test VM $clone." >&2
    if (( status == 0 )); then status=1; fi
  fi
  exit "$status"
}

TART_NO_AUTO_PRUNE=1 tart clone "$image" "$clone"
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "Starting test VM $clone..."
bgproc start -n "$clone" -t 900 -- tart run --no-graphics --no-audio --no-clipboard "$clone" >/dev/null
ip=$(tart ip --wait 120 "$clone")
guest=(
  ssh -F /dev/null -T
  -o BatchMode=yes -o ConnectTimeout=5 -o ServerAliveInterval=5 -o ServerAliveCountMax=2
  -o StrictHostKeyChecking=yes -o HostKeyAlias=web2desk-playwright
  -o "UserKnownHostsFile=\"$state_dir/known_hosts\"" -o GlobalKnownHostsFile=/dev/null
  -o IdentitiesOnly=yes -i "$state_dir/id_ed25519"
  "admin@$ip"
)

echo 'Waiting for the guest desktop session...'
deadline=$((SECONDS + 90))
# These commands inspect the guest's console user and GUI session.
# shellcheck disable=SC2016
until "${guest[@]}" 'test "$(stat -f %Su /dev/console)" = "$(id -un)" && launchctl print "gui/$(id -u)" >/dev/null 2>&1' </dev/null; do
  if (( SECONDS >= deadline )); then
    echo 'The guest desktop session did not become ready.' >&2
    exit 1
  fi
  sleep 1
done

echo 'Copying the worktree and running Playwright in the guest...'
# Send the current source and the matching host-built WASM output.
{
  git ls-files --cached --others --exclude-standard -z
  find "$icns_cache" -type f -print0
} |
  while IFS= read -r -d '' path; do
    if [[ -f "$path" || -L "$path" ]]; then printf '%s\0' "$path"; fi
  done |
  COPYFILE_DISABLE=1 tar -czf - --null -T - |
  "${guest[@]}" 'mkdir ~/web2desk-test && tar -xzf - -C ~/web2desk-test'

"${guest[@]}" /bin/bash -s <<'GUEST'
set -euo pipefail
export PATH="$HOME/.local/bin:$HOME/.vite-plus/bin:/usr/local/bin:$PATH"
export WEB2DESK_PEEKABOO_SOCKET="$HOME/Library/Application Support/Peekaboo/bridge.sock"

command -v peekaboo >/dev/null || { echo 'Install Peekaboo in the VM as described in HACKING.md.' >&2; exit 1; }
open -gj -a Peekaboo
deadline=$((SECONDS + 30))
until peekaboo permissions status --bridge-socket "$WEB2DESK_PEEKABOO_SOCKET" >/dev/null 2>&1; do
  if (( SECONDS >= deadline )); then
    echo 'The Peekaboo Bridge did not become ready in the guest.' >&2
    exit 1
  fi
  sleep 1
done

cd ~/web2desk-test
if command -v vp >/dev/null; then
  vp install --frozen-lockfile </dev/null
else
  vp_version=$(node -p "require('./package.json').devDependencies['vite-plus']")
  bun x --package "vite-plus@$vp_version" vp install --frozen-lockfile </dev/null
fi
node ./node_modules/electron/install.js </dev/null
./node_modules/.bin/vp run test:playwright </dev/null
GUEST
