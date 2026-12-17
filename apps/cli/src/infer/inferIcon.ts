import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';

import { http, MAX_DOCUMENT_BYTES } from '../http';
import { load } from 'cheerio/slim';
import * as log from 'loglevel';

import { fetchPage, type PageInfo } from './fetchPage';
import { decodeIcnsFile } from '../build/buildIcon';
import {
  decodeIcon,
  getIconFormat,
  type IconPixels,
  type IconFormat,
} from '../build/iconCodecs';
import { getTempDir, MAX_ICON_BYTES } from '../helpers/helpers';

const STORE_URL = 'https://nativefier.github.io/nativefier-icons/';
const MAX_CANDIDATES = 8;

type Candidate = { url: string; size: number; preview: boolean };

function resolveUrl(value: unknown, base: string): string | undefined {
  if (typeof value !== 'string' || !value || !URL.canParse(value, base)) return;
  const url = new URL(value, base);
  if (!['http:', 'https:'].includes(url.protocol)) return;
  url.hash = '';
  return url.href;
}

function declaredSize(sizes: unknown): number {
  if (typeof sizes !== 'string') return 0;
  let largest = 0;
  for (const match of sizes.matchAll(/(\d+)x(\d+)/gi)) {
    if (match[1] === match[2]) largest = Math.max(largest, Number(match[1]));
  }
  return largest;
}

async function getDocument(
  url: string,
  signal: AbortSignal,
): Promise<{ data: string; finalUrl: string }> {
  const response = await http.get(url, {
    maxResponseSize: MAX_DOCUMENT_BYTES,
    signal,
  });
  return { data: await response.text(), finalUrl: response.url };
}

async function pageIcons(
  { html, url: finalUrl }: PageInfo,
  signal: AbortSignal,
): Promise<Candidate[]> {
  const $ = load(html);
  const base =
    resolveUrl($('base[href]').first().attr('href'), finalUrl) ?? finalUrl;
  const candidates: Candidate[] = [];
  function add(
    url: string | undefined,
    sizes?: unknown,
    preview = false,
  ): void {
    if (!url || /\.svg$/i.test(new URL(url).pathname)) return;
    const size = declaredSize(sizes);
    // Some sites, including Google, only advertise their standard-density asset.
    const retina = new URL(url);
    if (retina.pathname.includes('/1x/')) {
      retina.pathname = retina.pathname.replace('/1x/', '/2x/');
      candidates.push({ url: retina.href, size: size * 2, preview });
    }
    candidates.push({ url, size, preview });
  }
  $('link[rel][href]').each((_, el) => {
    const rel = $(el).attr('rel')?.toLowerCase().split(/\s+/);
    if (
      rel?.some((token) =>
        ['icon', 'apple-touch-icon', 'apple-touch-icon-precomposed'].includes(
          token,
        ),
      )
    ) {
      add(resolveUrl($(el).attr('href'), base), $(el).attr('sizes'));
    }
  });
  const manifest = resolveUrl(
    $('link[rel~="manifest"]').first().attr('href'),
    base,
  );
  if (manifest) {
    try {
      const result = await getDocument(manifest, signal);
      const { icons } = JSON.parse(result.data) as { icons?: unknown };
      if (Array.isArray(icons)) {
        for (const icon of icons) {
          const entry = icon as {
            src?: unknown;
            sizes?: unknown;
            purpose?: string;
          };
          if (entry?.purpose !== 'monochrome')
            add(resolveUrl(entry?.src, result.finalUrl), entry?.sizes);
        }
      }
    } catch {
      log.debug('Could not read the web app manifest.');
    }
  }
  $(
    'meta[itemprop="image"],meta[property="og:image"],meta[name="msapplication-TileImage"]',
  ).each((_, el) => {
    add(
      resolveUrl($(el).attr('content'), base),
      undefined,
      $(el).attr('property') === 'og:image',
    );
  });
  return candidates;
}

// The icon store offers each design as PNG, ICO and ICNS. Compare the PNG
// against the site's artwork before converting the winner for the target OS.
async function storeIcon(
  targetUrl: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  const { data, finalUrl } = await getDocument(STORE_URL, signal);
  const $ = load(data);
  const target = new URL(targetUrl);
  const words = new Set(
    (target.hostname + target.pathname).toLowerCase().split(/[^a-z0-9]+/),
  );
  let best: string | undefined;
  let score = 0;
  $('#file-index a[href$=".png"]').each((_, el) => {
    const parts = $(el).text().trim().split('-');
    if (parts.length > score && parts.every((word) => words.has(word))) {
      best = resolveUrl($(el).attr('href'), finalUrl);
      score = parts.length;
    }
  });
  return best;
}

async function decodeCandidateIcns(data: Buffer): Promise<IconPixels> {
  const filePath = path.join(getTempDir('iconinfer'), 'candidate.icns');
  await writeFile(filePath, data);
  return decodeIcnsFile(filePath);
}

async function readCandidate(
  { url, preview }: Candidate,
  signal: AbortSignal,
): Promise<
  | { data: Buffer; format: IconFormat; size: number; preview: boolean }
  | undefined
> {
  try {
    const response = await http.get(url, {
      maxResponseSize: MAX_ICON_BYTES,
      signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
    });
    const data = Buffer.from(await response.arrayBuffer());
    const format = getIconFormat(data);
    if (!format) return;
    const { width, height } =
      format === 'icns'
        ? await decodeCandidateIcns(data)
        : await decodeIcon(data);
    if (width !== height) return;
    log.debug(`Found ${width}×${height} icon at ${url}`);
    return { data, format, size: width, preview };
  } catch {
    log.debug('Skipping unavailable or invalid icon', url);
    return;
  }
}

export async function inferIcon(
  targetUrl: string,
  platform: string,
  page?: Promise<PageInfo>,
): Promise<string | undefined> {
  log.debug(`Inferring icon for ${targetUrl} on ${platform}`);
  const source = await (page ?? fetchPage(targetUrl)).catch(() => ({
    html: '',
    url: targetUrl,
  }));
  const signal = AbortSignal.timeout(10_000);
  const [links, store] = await Promise.all([
    pageIcons(source, AbortSignal.timeout(3000)).catch(() => []),
    storeIcon(targetUrl, AbortSignal.timeout(3000)).catch(() => undefined),
  ]);
  const candidates = new Map<string, Candidate>();
  for (const item of links.sort(
    (a, b) => Number(a.preview) - Number(b.preview) || b.size - a.size,
  )) {
    if (!candidates.has(item.url)) candidates.set(item.url, item);
    if (candidates.size === MAX_CANDIDATES - 3) break;
  }
  for (const url of [
    store,
    resolveUrl('/apple-touch-icon.png', source.url),
    resolveUrl('/favicon.ico', source.url),
  ]) {
    if (url) candidates.set(url, { url, size: 0, preview: false });
  }
  let best: Awaited<ReturnType<typeof readCandidate>>;
  const queue = [...candidates.values()];
  while (queue.length) {
    const batch = await Promise.all(
      queue.splice(0, 3).map((item) => readCandidate(item, signal)),
    );
    for (const icon of batch) {
      if (
        icon &&
        (!best ||
          (best.preview && !icon.preview) ||
          (best.preview === icon.preview && icon.size > best.size))
      )
        best = icon;
    }
  }
  if (!best) return undefined;
  const iconPath = path.join(getTempDir('iconinfer'), `icon.${best.format}`);
  await writeFile(iconPath, best.data);
  return iconPath;
}
