import { http, MAX_DOCUMENT_BYTES } from '../http';

export type PageInfo = { html: string; url: string };

export async function fetchPage(url: string): Promise<PageInfo> {
  const response = await http.get(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.4 Safari/605.1.15',
    },
    maxResponseSize: MAX_DOCUMENT_BYTES,
    signal: AbortSignal.timeout(10000),
  });
  return { html: await response.text(), url: response.url };
}
