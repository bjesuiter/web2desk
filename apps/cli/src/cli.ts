#!/usr/bin/env node
import { setSourceMapsSupport } from 'node:module';

if (require.main === module) {
  // Installed CLI files live under node_modules. Enable maps before loading them.
  setSourceMapsSupport(true, { nodeModules: true });
  // oxlint-disable-next-line typescript/no-var-requires -- Load synchronously after enabling source maps.
  const { main } = require('./runCli') as typeof import('./runCli');
  main();
}
