import { load } from 'cheerio/slim';
import { fetchPage, type PageInfo } from './fetchPage';

export async function inferTitle(
  url: string,
  page: Promise<PageInfo> = fetchPage(url),
): Promise<string> {
  const { html } = await page;
  return load(html)('title').not('svg title').first().text().trim();
}
