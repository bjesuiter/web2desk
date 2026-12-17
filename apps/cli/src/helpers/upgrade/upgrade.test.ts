import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { findUpgradeApp } from './upgrade';

test('upgrades legacy apps and prefers the new config on later upgrades', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'web2desk-upgrade-'));
  try {
    const dir = path.join(root, 'resources', 'app');
    fs.mkdirSync(dir, { recursive: true });
    const executable = path.join(root, 'Example');
    fs.writeFileSync(executable, '');
    fs.writeFileSync(path.join(root, 'libexample.so'), '');
    const options = { name: 'Example', platform: 'linux', arch: 'x64' };
    fs.writeFileSync(
      path.join(dir, 'nativefier.json'),
      JSON.stringify(options),
    );
    expect(findUpgradeApp(executable)).toMatchObject({
      appRoot: root,
      legacyIdentity: true,
      options,
    });
    const config = path.join(dir, 'web2desk.json');
    fs.writeFileSync(
      config,
      JSON.stringify({
        ...options,
        appBundleId: 'com.electron.nativefier.example-nativefier-123456',
        zoom: 2,
      }),
    );
    expect(findUpgradeApp(executable)).toMatchObject({
      legacyIdentity: true,
      options: { zoom: 2 },
    });
    fs.writeFileSync(config, JSON.stringify(options));
    expect(findUpgradeApp(executable)?.legacyIdentity).toBe(false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
