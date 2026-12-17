import * as log from 'loglevel';
import { NtExecutable, NtExecutableResource, Resource } from 'resedit';

type WindowsInfo = {
  arch?: string;
  appVersion?: string;
  buildVersion?: string;
  appCopyright?: string;
};

const architectures = new Map([
  [0x014c, 'ia32'],
  [0x8664, 'x64'],
  [0xaa64, 'arm64'],
]);

function fixedVersion(ms: number, ls: number): string | undefined {
  // resedit initializes missing fixed fields to zero.
  if (!ms && !ls) return undefined;
  return [ms >>> 16, ms & 0xffff, ls >>> 16, ls & 0xffff].join('.');
}

export function readWindowsExecutable(bytes: Uint8Array): WindowsInfo {
  const info: WindowsInfo = {};
  try {
    const exe = NtExecutable.from(bytes, { ignoreCert: true });
    info.arch = architectures.get(exe.newHeader.fileHeader.machine);
    const { entries } = NtExecutableResource.from(exe);
    let productVersion: string | undefined;
    let fileVersion: string | undefined;
    for (const entry of entries) {
      if (entry.type !== 16) continue; // RT_VERSION
      try {
        const [version] = Resource.VersionInfo.fromEntries([entry]);
        for (const language of version.getAllLanguagesForStringValues()) {
          const values = version.getStringValues(language);
          info.appVersion ??= values.ProductVersion?.trimEnd() || undefined;
          info.buildVersion ??= values.FileVersion?.trimEnd() || undefined;
          info.appCopyright ??= values.LegalCopyright?.trimEnd() || undefined;
        }
        const fixed = version.fixedInfo;
        productVersion ??= fixedVersion(
          fixed.productVersionMS,
          fixed.productVersionLS,
        );
        fileVersion ??= fixedVersion(fixed.fileVersionMS, fixed.fileVersionLS);
      } catch (error) {
        log.debug('Skipping invalid Windows version resource', error);
      }
    }
    // Prefer original strings from any translation over numeric versions.
    info.appVersion ??= productVersion;
    info.buildVersion ??= fileVersion;
  } catch (error) {
    log.debug('Could not read Windows executable resources', error);
  }
  return info;
}
