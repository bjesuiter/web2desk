import { createHash } from 'node:crypto';
import type { PageInfo } from '../../infer/fetchPage';
import * as log from 'loglevel';
import sanitize = require('sanitize-filename');

import { sanitizeFilename } from '../../utils/sanitizeFilename';
import { inferTitle } from '../../infer/inferTitle';
import { DEFAULT_APP_NAME } from '../../constants';

type NameParams = {
  packager: {
    name?: string;
    upgrade?: boolean;
    platform?: string;
    targetUrl: string;
  };
};

function isAppTitle(title: string): boolean {
  return (
    Array.from(title).length <= 40 &&
    /[\p{L}\p{N}]/u.test(title) &&
    sanitize(title) === title &&
    !/^(?:web\s*app|untitled(?: document)?|loading[.…]*|sign in|log ?in|access denied|just a moment[.…]*|(?:4|5)\d\d\b.*)$/i.test(
      title,
    )
  );
}

export async function name(
  { packager }: NameParams,
  page?: Promise<PageInfo>,
): Promise<string> {
  const { name, platform, targetUrl } = packager;
  if (name)
    return sanitizeFilename(packager.upgrade ? undefined : platform, name);

  try {
    const title = (await inferTitle(targetUrl, page))
      .replace(/\s+/g, ' ')
      .trim();
    if (isAppTitle(title)) return sanitizeFilename(platform, title);
  } catch (error: unknown) {
    log.warn('Unable to read the page title. Using the hostname.', error);
  }

  // Match Electron Packager's 100-character executable name limit.
  const host = URL.parse(targetUrl)?.hostname.replaceAll('.', ' ').trim();
  if (host && host.length > 100) {
    const suffix = createHash('sha256').update(host).digest('hex').slice(0, 10);
    return sanitizeFilename(
      undefined,
      host.slice(0, 89).trimEnd() + '-' + suffix,
    );
  }
  return sanitizeFilename(undefined, host || DEFAULT_APP_NAME);
}
