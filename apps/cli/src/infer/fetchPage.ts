import axios from 'axios';
import { load } from 'cheerio/slim';
import * as log from 'loglevel';

export type PageInfo = { html: string; url: string };

export function pageTitle(html: string): string {
  return load(html)('title').not('svg title').first().text().trim();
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
    return {
      html: await page.evaluate(() => document.head.outerHTML),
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
