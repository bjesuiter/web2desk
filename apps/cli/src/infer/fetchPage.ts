import axios from 'axios';

export type PageInfo = { html: string; url: string };

export async function fetchPage(url: string): Promise<PageInfo> {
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
  return { html, url: finalUrl };
}
