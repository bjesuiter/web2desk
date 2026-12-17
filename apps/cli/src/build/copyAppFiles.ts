import { cp } from 'node:fs/promises';

export function copyAppFiles(
  source: string,
  destination: string,
  options: { force?: boolean; preserveTimestamps?: boolean } = {},
): Promise<void> {
  return cp(source, destination, {
    recursive: true,
    // Electron framework links must still resolve after the staging tree is removed.
    verbatimSymlinks: true,
    ...options,
  });
}
