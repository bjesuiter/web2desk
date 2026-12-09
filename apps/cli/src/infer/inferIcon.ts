import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';

import axios from 'axios';
import gitCloud = require('gitcloud');
import * as log from 'loglevel';
import pageIcon from 'page-icon';

import { getIconFormat } from '../build/iconCodecs';
import { getTempDir, MAX_ICON_BYTES } from '../helpers/helpers';

const GITCLOUD_URL = 'https://nativefier.github.io/nativefier-icons/';
const STORE_EXTENSIONS = new Set(['.ico', '.icns', '.png']);

async function inferIconFromStore(
  targetUrl: string,
  preferredExtension: string,
): Promise<Buffer | undefined> {
  const normalizedUrl = targetUrl.toLowerCase();
  const cloudIcons = await gitCloud(GITCLOUD_URL);
  let best: { score: number; ext: string; url: string } | undefined;

  for (const { name, url } of cloudIcons) {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    if (!STORE_EXTENSIONS.has(ext)) continue;
    const score = name
      .split('-')
      .filter((word) => normalizedUrl.includes(word)).length;
    if (
      score > (best?.score ?? 0) ||
      (score === best?.score &&
        ext === preferredExtension &&
        best.ext !== preferredExtension)
    ) {
      best = { score, ext, url };
    }
  }

  if (!best) return undefined;
  const { data } = await axios.get<Buffer>(best.url, {
    responseType: 'arraybuffer',
    maxContentLength: MAX_ICON_BYTES,
    signal: AbortSignal.timeout(10_000),
  });
  return data;
}

function checkInferredIcon(
  bytes: Buffer | undefined,
):
  | { data: Buffer; format: NonNullable<ReturnType<typeof getIconFormat>> }
  | undefined {
  if (!bytes || bytes.length > MAX_ICON_BYTES) return undefined;
  const format = getIconFormat(bytes);
  if (!format) return undefined;
  return { data: bytes, format };
}

export async function inferIcon(
  targetUrl: string,
  platform: string,
): Promise<string | undefined> {
  log.debug(`Inferring icon for ${targetUrl} on ${platform}`);
  const pageExtension = platform === 'win32' ? '.ico' : '.png';
  const storeExtension =
    platform === 'darwin' || platform === 'mas' ? '.icns' : pageExtension;
  let icon;
  try {
    icon = checkInferredIcon(
      await inferIconFromStore(targetUrl, storeExtension),
    );
  } catch (error: unknown) {
    log.debug('Could not infer icon from store.', error);
  }
  if (!icon) {
    log.debug(`Trying to extract a ${pageExtension} icon from the page.`);
    const pageResult = await pageIcon(targetUrl, { ext: pageExtension });
    icon = checkInferredIcon(pageResult?.data);
  }
  if (!icon) return undefined;

  const iconPath = path.join(getTempDir('iconinfer'), `icon.${icon.format}`);
  await writeFile(iconPath, icon.data);
  return iconPath;
}
