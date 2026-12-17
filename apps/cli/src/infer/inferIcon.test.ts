import { readFile } from 'node:fs/promises';

import { decodeIcon, encodePng } from '../build/iconCodecs';
import { inferIcon } from './inferIcon';

const get = vi.hoisted(() => vi.fn());
vi.mock('axios', () => ({ default: { get } }));

const origin = 'https://example.com';
async function png(width: number, height = width) {
  return await encodePng({
    width,
    height,
    data: new Uint8Array(width * height * 4),
  });
}

async function infer(html: string, files: Record<string, Buffer | string>) {
  get.mockImplementation(async (url: string) => {
    if (!(url in files)) throw new Error('Unavailable');
    return { data: files[url] };
  });
  const result = await inferIcon(
    origin,
    'darwin',
    Promise.resolve({ html, url: origin + '/app/' }),
  );
  expect(result).toBeDefined();
  return await decodeIcon(await readFile(result!));
}

test('compares decoded dimensions of manifest and page icons after redirects', async () => {
  const icon = await infer(
    `
    <link rel="icon" href="icon.png" sizes="1024x1024">
    <link rel="manifest" href="/assets/app.webmanifest">
    <meta property="og:image" content="/preview.png">
    <link rel="apple-touch-icon" href="/broken.png">
    <link rel="icon" href="/banner.png">
  `,
    {
      [origin + '/app/icon.png']: await png(32),
      [origin + '/assets/app.webmanifest']: JSON.stringify({
        icons: [{ src: 'big.png' }],
      }),
      [origin + '/assets/big.png']: await png(256),
      [origin + '/preview.png']: await png(512),
      [origin + '/banner.png']: await png(600, 400),
      [origin + '/broken.png']: Buffer.from('not an icon'),
    },
  );
  expect(icon.width).toBe(256);
});

test('tries a high-density version of an advertised 1x logo', async () => {
  const icon = await infer('<meta itemprop="image" content="/1x/logo.png">', {
    [origin + '/1x/logo.png']: await png(128),
    [origin + '/2x/logo.png']: await png(256),
  });
  expect(icon.width).toBe(256);
});

test('falls back to favicon when the manifest is invalid', async () => {
  const icon = await infer('<link rel="manifest" href="/manifest.json">', {
    [origin + '/manifest.json']: 'invalid',
    [origin + '/favicon.ico']: await png(32),
  });
  expect(icon.width).toBe(32);
});

test('uses the PNG produced from a dynamic SVG favicon', async () => {
  const renderedIcon = await png(1024);
  const result = await inferIcon(
    origin,
    'darwin',
    Promise.resolve({
      html: '<link rel="icon" href="/dynamic">',
      url: origin,
      renderedIcon,
    }),
  );
  expect(await readFile(result!)).toEqual(renderedIcon);
});
