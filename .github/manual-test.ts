import { $ } from 'bun';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cases = [
  {
    url: 'https://npmjs.com/',
    args: [],
    inject: true,
    check:
      'Check CSS and JS injection, context menu links in new windows and macOS tabs, navigation and zoom shortcuts.',
  },
  {
    url: 'https://google.com/',
    args: ['--tray'],
    check: 'Check the tray icon.',
  },
  {
    url: 'https://google.com/',
    args: ['--tray', 'start-in-tray'],
    check: 'Check that the window starts hidden and opens via the tray icon.',
  },
  {
    url: 'https://meet.jit.si/web2desk-test',
    args: [],
    check:
      'Join the meeting and share a screen. Check the picker and thumbnail. macOS may block screen recording for temporary apps.',
  },
];
for (const [index, scenario] of cases.entries()) {
  const name = 'web2desk-smoke-test-' + String(index + 1);
  const dir = mkdtempSync(join(tmpdir(), name + '-'));
  try {
    const args = [...scenario.args];
    if (scenario.inject) {
      const css = join(dir, 'inject.css');
      const js = join(dir, 'inject.js');
      await Bun.write(css, '* { background-color: blue; }');
      await Bun.write(js, 'alert("hello world from inject");');
      args.push('--inject', css, '--inject', js);
    }
    await $`node ./dist/cli/lib/cli.js ${scenario.url} --name ${name} ${args} ${dir}`;
    console.log(
      scenario.check,
      'Check the console for Electron errors and deprecations.',
    );
    const { platform, arch } = process;
    const base = join(dir, `${name}-${platform}-${arch}`, name);
    if (platform === 'darwin') await $`open -a ${base + '.app'}`;
    else await $`${platform === 'win32' ? base + '.exe' : base}`;
    if (prompt('Close the app. Did everything work as expected? [yN]') !== 'y')
      throw new Error('Smoke test failed.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
