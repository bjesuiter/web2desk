import { IconIcns, IconIco } from '@shockpkg/icon-encoder';

export type IconFormat = 'png' | 'jpeg' | 'jxl' | 'webp' | 'ico' | 'icns';

export type IconPixels = {
  width: number;
  height: number;
  data: Uint8Array;
};

const MAX_ICON_PIXELS = 16 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JXL_CONTAINER = Buffer.from([
  0, 0, 0, 12, 74, 88, 76, 32, 13, 10, 135, 10,
]);
const ICO_SIZES = [16, 32, 48, 256];
const ICNS_SLOTS: [number, string[]][] = [
  [16, ['ic04']],
  [32, ['ic05', 'ic11']],
  [64, ['ic12']],
  [128, ['ic07']],
  [256, ['ic08', 'ic13']],
  [512, ['ic09', 'ic14']],
  [1024, ['ic10']],
];

export function getIconFormat(bytes: Buffer): IconFormat | undefined {
  if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (
    (bytes[0] === 0xff && bytes[1] === 0x0a) ||
    bytes.subarray(0, 12).equals(JXL_CONTAINER)
  ) {
    return 'jxl';
  }
  if (
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x00010000) {
    return 'ico';
  }
  if (bytes.toString('latin1', 0, 4) === 'icns') return 'icns';
  return undefined;
}

function assertStaticWebp(bytes: Buffer): void {
  if (bytes.readUInt32LE(4) !== bytes.length - 8) {
    throw new Error('Invalid WebP container length');
  }

  let offset = 12;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) {
      throw new Error('Truncated WebP chunk header');
    }
    const tag = bytes.toString('latin1', offset, offset + 4);
    const chunkSize = bytes.readUInt32LE(offset + 4);
    const payload = offset + 8;
    const next = payload + chunkSize + (chunkSize % 2);
    if (next > bytes.length) {
      throw new Error('Truncated WebP chunk');
    }
    if (tag === 'VP8X' && chunkSize !== 10) {
      throw new Error('Invalid extended WebP header');
    }
    if (
      tag === 'ANIM' ||
      tag === 'ANMF' ||
      (tag === 'VP8X' && (bytes[payload] & 0x02) !== 0)
    ) {
      throw new Error(
        'Animated WebP icons are not supported. Use a static image.',
      );
    }
    offset = next;
  }
}

export async function decodeIcon(bytes: Buffer): Promise<IconPixels> {
  const format = getIconFormat(bytes);
  if (!format) {
    throw new Error(
      'Unsupported icon format. Use PNG, ICO, ICNS, JPEG, JPEG XL, or static WebP.',
    );
  }
  if (format === 'icns') {
    throw new Error('ICNS input requires the ICNS decoder');
  }
  if (format === 'webp') {
    assertStaticWebp(bytes);
  }

  const { Image } = await import('imagescript');
  const image = await Image.decode(bytes, { maxPixels: MAX_ICON_PIXELS });
  return readPixels(image);
}

function readPixels(image: {
  width: number;
  height: number;
  bitmap: Uint8ClampedArray;
}): IconPixels {
  const { width, height, bitmap } = image;
  return {
    width,
    height,
    data: new Uint8Array(bitmap.buffer, bitmap.byteOffset, bitmap.byteLength),
  };
}

async function imageFromPixels(pixels: IconPixels) {
  const { Image } = await import('imagescript');
  const image = new Image(pixels.width, pixels.height);
  image.bitmap = pixels.data;
  return image;
}

async function squareIcon(pixels: IconPixels, size: number) {
  const image = await imageFromPixels(pixels);
  return image.resize({ width: size, height: size, fit: 'contain' });
}

export async function encodePng(pixels: IconPixels): Promise<Buffer> {
  const image = await imageFromPixels(pixels);
  return Buffer.from(await image.encodePNG());
}

export async function encodeIco(pixels: IconPixels): Promise<Buffer> {
  const icon = new IconIco();
  for (const size of ICO_SIZES) {
    const image = await squareIcon(pixels, size);
    await icon.addFromRgba(readPixels(image), size === 256);
  }
  return Buffer.from(icon.encode());
}

export async function encodeIcns(pixels: IconPixels): Promise<Buffer> {
  const icon = new IconIcns();
  for (const [size, tags] of ICNS_SLOTS) {
    const image = await squareIcon(pixels, size);
    await icon.addFromRgba(readPixels(image), tags);
  }
  return Buffer.from(icon.encode());
}

export async function encodeTrayPng(pixels: IconPixels): Promise<Buffer> {
  const image = await squareIcon(pixels, 256);
  return Buffer.from(await image.encodePNG());
}
