import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';

import { decodeIcnsFile } from '../build/buildIcon';
import { decodeIcon, encodePng } from '../build/iconCodecs';
import { inferIcon } from './inferIcon';

afterEach(() => {
  vi.restoreAllMocks();
});
vi.mock('../build/buildIcon', () => ({ decodeIcnsFile: vi.fn() }));

const origin = 'https://example.com';
async function png(width: number, height = width): Promise<Buffer> {
  return await encodePng({
    width,
    height,
    data: new Uint8Array(width * height * 4),
  });
}

async function inferFile(
  html: string,
  files: Record<string, Buffer | string>,
): Promise<string> {
  vi.spyOn(globalThis, 'fetch').mockImplementation((request) => {
    const url = new Request(request).url;
    if (!(url in files)) return Promise.reject(new Error('Unavailable'));
    const response = new Response(new Uint8Array(Buffer.from(files[url])));
    return Promise.resolve(
      Object.defineProperty(response, 'url', { value: url }),
    );
  });
  const result = await inferIcon(
    origin,
    'darwin',
    Promise.resolve({ html, url: origin + '/app/' }),
  );
  expect(result).toBeDefined();
  return result!;
}

async function infer(
  html: string,
  files: Record<string, Buffer | string>,
): ReturnType<typeof decodeIcon> {
  return await decodeIcon(await readFile(await inferFile(html, files)));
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

test('ranks an ICNS icon by its decoded dimensions and preserves its bytes', async () => {
  const icns = await readFile(
    resolve(__dirname, '../../../../packages/icns-wasm/fixtures/png.icns'),
  );
  vi.mocked(decodeIcnsFile).mockImplementationOnce(async (filePath) => {
    expect(await readFile(filePath)).toEqual(icns);
    return { width: 512, height: 512, data: Buffer.alloc(512 * 512 * 4) };
  });
  const iconPath = await inferFile(
    '<link rel="icon" href="/icon.icns"><link rel="icon" href="/icon.png">',
    {
      [origin + '/icon.icns']: icns,
      [origin + '/icon.png']: await png(256),
    },
  );
  expect(iconPath).toMatch(/\.icns$/);
  expect(await readFile(iconPath)).toEqual(icns);
});

test('reserves candidate slots for dedicated icons ahead of social previews', async () => {
  const previews = Array.from(
    { length: 5 },
    (_, i) => `<meta property="og:image" content="/preview-${i}.png">`,
  ).join('');
  const icon = await infer(
    previews + '<meta name="msapplication-TileImage" content="/tile.png">',
    {
      [origin + '/tile.png']: await png(128),
      [origin + '/preview-0.png']: await png(512),
    },
  );
  expect(icon.width).toBe(128);
});

test('recognizes the touch icon even when also listed as a social preview', async () => {
  const icon = await infer(
    '<meta property="og:image" content="/apple-touch-icon.png"><meta property="og:image" content="/preview.png">',
    {
      [origin + '/apple-touch-icon.png']: await png(128),
      [origin + '/preview.png']: await png(512),
    },
  );
  expect(icon.width).toBe(128);
});
