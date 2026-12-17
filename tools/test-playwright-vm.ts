import { $ } from 'bun';
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { buildIcnsWasm } from '../packages/icns-wasm/build.ts';

const image = 'web2desk-playwright-v1';
const state = join(homedir(), '.local/state/web2desk-playwright');
if (process.platform !== 'darwin' || process.arch !== 'arm64')
  throw new Error('The Playwright VM requires an Apple Silicon Mac.');
if (
  !Bun.which('tart') ||
  !Bun.which('bgproc') ||
  !existsSync(join(state, 'id_ed25519')) ||
  !existsSync(join(state, 'known_hosts')) ||
  (await $`tart get ${image}`.quiet().nothrow()).exitCode !== 0
) {
  throw new Error(
    `Set up ${image} and its SSH keys as described in HACKING.md.`,
  );
}
const cache = relative(process.cwd(), buildIcnsWasm());
const clone = 'web2desk-playwright-' + crypto.randomUUID();
function cleanup(): void {
  const run = (cmd: string[]): number =>
    Bun.spawnSync(cmd, { stdout: 'ignore', stderr: 'ignore' }).exitCode;
  run(['tart', 'stop', '--timeout', '20', clone]);
  run(['bgproc', 'stop', '-n', clone]);
  run(['bgproc', 'clean', '-n', clone]);
  if (run(['tart', 'delete', clone]) !== 0) {
    console.error('Could not delete test VM ' + clone);
    process.exitCode = 1;
  }
}
await $`TART_NO_AUTO_PRUNE=1 tart clone ${image} ${clone}`;
process.once('exit', cleanup);
process.once('SIGINT', () => process.exit(130));
process.once('SIGTERM', () => process.exit(143));
await $`bgproc start -n ${clone} -t 900 -- tart run --no-graphics --no-audio --no-clipboard ${clone}`;
const ip = (await $`tart ip --wait 120 ${clone}`.text()).trim();
const guest = [
  'ssh',
  '-F',
  '/dev/null',
  '-T',
  '-o',
  'BatchMode=yes',
  '-o',
  'ConnectTimeout=5',
  '-o',
  'ServerAliveInterval=5',
  '-o',
  'ServerAliveCountMax=2',
  '-o',
  'StrictHostKeyChecking=yes',
  '-o',
  'HostKeyAlias=web2desk-playwright',
  '-o',
  `UserKnownHostsFile="${state}/known_hosts"`,
  '-o',
  'GlobalKnownHostsFile=/dev/null',
  '-o',
  'IdentitiesOnly=yes',
  '-i',
  join(state, 'id_ed25519'),
  'admin@' + ip,
];
const ready =
  'test "$(stat -f %Su /dev/console)" = "$(id -un)" && launchctl print "gui/$(id -u)" >/dev/null 2>&1';
const deadline = Date.now() + 90000;
while (
  (await $`${guest} ${ready} < /dev/null`.quiet().nothrow()).exitCode !== 0
) {
  if (Date.now() >= deadline)
    throw new Error('Guest desktop session did not become ready.');
  await Bun.sleep(1000);
}
const paths = (
  await $`git ls-files --cached --others --exclude-standard -z`.text()
).split('\0');
paths.push(...readdirSync(cache).map((file) => join(cache, file)));
const files = paths.filter((path) => {
  if (!path) return false;
  const entry = lstatSync(path, { throwIfNoEntry: false });
  return entry?.isFile() || entry?.isSymbolicLink();
});
const list = Buffer.from(files.join('\0') + '\0');
try {
  // Bun Shell only reports the last command's status. Stream with pipefail
  // so a partial archive cannot start a test run even if SSH succeeds.
  const transfer = 'COPYFILE_DISABLE=1 tar -czf - --null -T - | "$@"';
  await $`bash -o pipefail -c ${transfer} transfer ${guest} "mkdir ~/web2desk-test && tar -xzf - -C ~/web2desk-test" < ${list}`;
  const script = Buffer.from(`
set -euo pipefail
export PATH="$HOME/.local/bin:$HOME/.vite-plus/bin:/usr/local/bin:$PATH"
export WEB2DESK_PEEKABOO_SOCKET="$HOME/Library/Application Support/Peekaboo/bridge.sock"
open -gj -a Peekaboo
deadline=$((SECONDS + 30))
until peekaboo permissions status --bridge-socket "$WEB2DESK_PEEKABOO_SOCKET" >/dev/null 2>&1; do
  if (( SECONDS >= deadline )); then echo 'Peekaboo Bridge did not become ready.' >&2; exit 1; fi
  sleep 1
done
cd ~/web2desk-test
bun install --frozen-lockfile </dev/null
node ./node_modules/electron/install.js </dev/null
./node_modules/.bin/vp run test:playwright </dev/null
`);
  await $`${guest} /bin/bash -s < ${script}`;
} catch (error) {
  await $`bgproc logs -n ${clone} --tail 20`.nothrow();
  throw error;
}
