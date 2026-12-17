import { fetchPage, pageTitle, type PageInfo } from './fetchPage';

export async function inferTitle(
  url: string,
  page: Promise<PageInfo> = fetchPage(url),
): Promise<string> {
  return pageTitle((await page).html);
}
