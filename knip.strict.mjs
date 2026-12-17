import baseConfig from './knip.json' with { type: 'json' };

const config = structuredClone(baseConfig);

// Electron provides this module at runtime and Packager ships the binary.
config.workspaces['apps/electron'].ignoreDependencies = ['electron'];

// Strict skips type-only imports. The published CLI declarations use CreateOptions.
config.workspaces['apps/cli'].ignoreDependencies = ['@electron/asar'];

export default config;
