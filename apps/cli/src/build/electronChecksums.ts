import { readFile } from 'node:fs/promises';
import type { ElectronPackagerOptions } from '../../shared/lib/options/model';

const customElectronFilename =
  /^(?:(?:npm_config|npm_package_config)_)?electron_custom_?filename$/i;

export async function getElectronDownloadOptions({
  download,
  electronVersion,
  electronZipDir,
}: ElectronPackagerOptions): Promise<ElectronPackagerOptions['download']> {
  if (
    !electronVersion ||
    electronZipDir ||
    download?.checksums ||
    download?.unsafelyDisableChecksums ||
    download?.mirrorOptions?.customFilename ||
    download?.downloader ||
    download?.cacheMode !== undefined ||
    Object.entries(process.env).some(
      ([name, value]) => value && customElectronFilename.test(name),
    )
  ) {
    return download;
  }

  const version = electronVersion.replace(/^v/, '');
  // Let @electron/get handle releases from before all releases shipped checksums.
  if (Number.parseInt(version, 10) < 2) {
    return download;
  }

  // @electron/get fetches manifests afresh by default, even with a cached ZIP.
  // Cache the release manifest alongside the ZIP and still validate the ZIP's digest.
  const { downloadArtifact } = await import('@electron/get');
  const manifestPath = await downloadArtifact({
    ...download,
    artifactName: 'SHASUMS256.txt',
    isGeneric: true,
    version,
  });
  const manifest = await readFile(manifestPath, 'utf8');
  const checksums = Object.fromEntries(
    Array.from(
      manifest.matchAll(/^([a-f\d]{64}) [ *]([^\r\n]+)\r?$/gim),
      ([, hash, file]) => [file, hash],
    ),
  );
  return { ...download, checksums };
}
