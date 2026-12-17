import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';
import { gzipSync } from 'node:zlib';

import { DEFAULT_FIREFOX_VERSION } from './constants';
import { encodePng } from './build/iconCodecs';
import { inferIcon } from './infer/inferIcon';
import { http } from './http';
import { getLatestFirefoxVersion } from './infer/browsers/inferFirefoxVersion';
import { fetchPage } from './infer/fetchPage';

async function serve(
  handler: RequestListener,
): Promise<{ server: import('node:http').Server; origin: string }> {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

beforeEach(() => {
  vi.stubEnv('no_proxy', '127.0.0.1');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test('page inference retains the redirected URL and Safari user agent', async () => {
  const { origin } = await serve((req, res) => {
    if (req.url === '/') res.writeHead(302, { location: '/app/' }).end();
    else res.end(req.headers['user-agent']);
  });
  const page = await fetchPage(origin);
  expect(page.url).toBe(origin + '/app/');
  expect(page.html).toContain('Version/15.4 Safari/605.1.15');
});

test('server errors fail immediately without a retry', async () => {
  let requests = 0;
  const { origin } = await serve((_, res) => {
    requests++;
    res.writeHead(503).end();
  });
  await expect(fetchPage(origin)).rejects.toMatchObject({
    response: { status: 503 },
  });
  expect(requests).toBe(1);
});

test('browser lookup requires exactly 200 and falls back on invalid JSON', async () => {
  const { origin } = await serve((req, res) => {
    res.writeHead(req.url === '/partial' ? 206 : 200);
    res.end(
      req.url === '/invalid' ? '{' : '{"LATEST_FIREFOX_VERSION":"123.4"}',
    );
  });
  expect(await getLatestFirefoxVersion(origin)).toBe('123.4');
  for (const path of ['/partial', '/invalid']) {
    expect(await getLatestFirefoxVersion(origin + path)).toBe(
      DEFAULT_FIREFOX_VERSION,
    );
  }
});

test('page limit counts decompressed bytes', async () => {
  const { origin } = await serve((_, res) => {
    res.writeHead(200, { 'content-encoding': 'gzip' });
    res.end(gzipSync(Buffer.alloc(4 * 1024 * 1024 + 1)));
  });
  await expect(fetchPage(origin)).rejects.toMatchObject({
    name: 'ResponseSizeError',
    maxResponseSize: 4 * 1024 * 1024,
  });
});

test('resolves icons after a manifest redirect and skips a stalled stream over 16 MiB', async () => {
  const icon = await encodePng({
    width: 32,
    height: 32,
    data: new Uint8Array(32 * 32 * 4),
  });
  const { origin } = await serve((req, res) => {
    switch (req.url) {
      case '/manifest':
        return res.writeHead(302, { location: '/assets/manifest' }).end();
      case '/assets/manifest':
        return res.end('{"icons":[{"src":"valid.png"}]}');
      case '/assets/valid.png':
        return res.end(icon);
      case '/large':
        res.write(Buffer.alloc(16 * 1024 * 1024));
        res.write('x');
        return;
      default:
        return res.writeHead(404).end();
    }
  });
  const fetchLocal = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (request, init) => {
    if (new Request(request).url.startsWith(origin + '/'))
      return fetchLocal(request, init);
    return new Response(null, { status: 404 });
  });
  const html =
    '<link rel="manifest" href="/manifest"><link rel="icon" href="/large">';
  const result = await inferIcon(
    origin,
    'linux',
    Promise.resolve({ html, url: origin }),
  );
  expect(await readFile(result!)).toEqual(icon);
}, 2500);

test('the page deadline applies while reading a stalled body', async () => {
  const { origin } = await serve((_, res) => {
    res.write('partial');
  });
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const deadline = vi
    .spyOn(AbortSignal, 'timeout')
    .mockImplementationOnce(() => timeout(150));
  await expect(fetchPage(origin)).rejects.toMatchObject({
    name: 'TimeoutError',
  });
  expect(deadline).toHaveBeenCalledWith(10000);
});

test('caller cancellation interrupts a body after headers arrive', async () => {
  const { origin } = await serve((_, res) => {
    res.write('partial');
  });
  const controller = new AbortController();
  const response = await http.get(origin, { signal: controller.signal });
  const body = response.text();
  controller.abort();
  await expect(body).rejects.toMatchObject({ name: 'AbortError' });
});

test('HTTP and HTTPS use the configured proxy except for NO_PROXY destinations', async () => {
  const { origin, server } = await serve((_, res) => {
    res.end('direct');
  });
  const tunnels: string[] = [];
  server.on('connect', (req, socket) => {
    tunnels.push(req.url!);
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  });
  for (const key of ['http_proxy', 'https_proxy', 'no_proxy'])
    vi.stubEnv(key, undefined);
  vi.stubEnv('HTTP_PROXY', origin);
  vi.stubEnv('HTTPS_PROXY', origin);
  vi.stubEnv('NO_PROXY', '127.0.0.1');
  // The dispatcher reads proxy addresses when the client is created.
  vi.resetModules();
  const { http: client } = await import('./http.js');
  expect(await client.get(origin).text()).toBe('direct');
  for (const protocol of ['http', 'https']) {
    await expect(client.get(protocol + '://example.invalid')).rejects.toThrow();
  }
  expect(tunnels).toEqual(['example.invalid:80', 'example.invalid:443']);
});
