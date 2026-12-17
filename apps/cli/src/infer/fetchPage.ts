import axios from 'axios';
import { load } from 'cheerio/slim';
import * as log from 'loglevel';

export type PageInfo = { html: string; url: string; renderedIcon?: Buffer };

export function pageTitle(html: string): string {
  return load(html)('title').not('svg title').first().text().trim();
}

// Run inside the temporary browser. Decode SVG as an image, never as a document.
async function renderVectorIcon(): Promise<string | undefined> {
  const link = document.querySelector<HTMLLinkElement>(
    'link[rel~="icon"][href]',
  );
  if (!link || new URL(link.href).origin !== location.origin) return;
  const response = await fetch(link.href, {
    signal: AbortSignal.timeout(3000),
  });
  if (
    !response.ok ||
    !response.headers.get('content-type')?.startsWith('image/svg+xml')
  )
    return;
  const image = new Image();
  image.src = URL.createObjectURL(await response.blob());
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.drawImage(image, 0, 0, 1024, 1024);
  return canvas.toDataURL('image/png').split(',')[1];
}

async function renderHead(url: string): Promise<PageInfo> {
  const { chromium } = await import('playwright-core');
  const launch = { chromiumSandbox: true, timeout: 8000 };
  const browser = await chromium
    .launch({ ...launch, channel: 'chrome' })
    .catch(() => chromium.launch(launch));
  try {
    const page = await browser.newPage({ acceptDownloads: false });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 8000 });
    await page.waitForFunction(() => document.title.trim(), undefined, {
      timeout: 5000,
    });
    const html = await page.evaluate(() => document.head.outerHTML);
    const png = await page.evaluate(renderVectorIcon).catch(() => undefined);
    return {
      html,
      renderedIcon: png ? Buffer.from(png, 'base64') : undefined,
      url: page.url(),
    };
  } finally {
    await browser.close();
  }
}

export async function fetchPage(
  url: string,
  renderMissingTitle = true,
): Promise<PageInfo> {
  const { data: html, request } = await axios.get<string>(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.4 Safari/605.1.15',
    },
    responseType: 'text',
    maxContentLength: 4 * 1024 * 1024,
    signal: AbortSignal.timeout(10000),
  });
  const finalUrl =
    (request as { res?: { responseUrl?: string } } | undefined)?.res
      ?.responseUrl ?? url;
  if (
    renderMissingTitle &&
    /^https?:/i.test(finalUrl) &&
    !pageTitle(html) &&
    /<script\b/i.test(html)
  ) {
    try {
      return await renderHead(finalUrl);
    } catch (error) {
      log.debug('Could not render a dynamic page title.', error);
    }
  }
  return { html, url: finalUrl };
}
