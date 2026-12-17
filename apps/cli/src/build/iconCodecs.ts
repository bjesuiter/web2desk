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

function icoImageSize(
  image: Buffer,
): { area: number; depth: number } | undefined {
  if (
    image.length >= 24 &&
    image.subarray(0, 8).equals(PNG_SIGNATURE) &&
    image.toString('latin1', 12, 16) === 'IHDR'
  ) {
    return { area: image.readUInt32BE(16) * image.readUInt32BE(20), depth: 32 };
  }
  if (image.length < 12) return undefined;

  const headerSize = image.readUInt32LE(0);
  if (headerSize === 12) {
    // The CORE header has 16-bit dimensions and includes the AND-mask height.
    const height = Math.floor(image.readUInt16LE(6) / 2);
    return {
      area: image.readUInt16LE(4) * height,
      depth: image.readUInt16LE(10),
    };
  }
  if (headerSize < 16 || headerSize > image.length) return undefined;

  const height = Math.floor(Math.abs(image.readInt32LE(8)) / 2);
  return { area: image.readInt32LE(4) * height, depth: image.readUInt16LE(14) };
}

function writeIcoProbe(bytes: Buffer, offset: number): void {
  // Transparent 1×1 Windows DIB. ImageScript checks the first entry's header
  // to identify the container, even when it can decode a different DIB header.
  bytes.set([1, 1, 0, 0, 1, 0, 32, 0], 6);
  bytes.writeUInt32LE(48, 14);
  bytes.writeUInt32LE(offset, 18);
  bytes.writeUInt32LE(40, offset);
  bytes.writeUInt32LE(1, offset + 4);
  bytes.writeUInt32LE(2, offset + 8);
  bytes.writeUInt16LE(1, offset + 12);
  bytes.writeUInt16LE(32, offset + 14);
  bytes[offset + 44] = 0x80;
}

function largestIcoImage(bytes: Buffer): Buffer {
  const headerSize = 6;
  const entrySize = 16;
  const count = bytes.length >= headerSize ? bytes.readUInt16LE(4) : 0;
  const dataStart = headerSize + count * entrySize;
  if (count === 0 || dataStart > bytes.length) {
    throw new Error('Invalid ICO directory');
  }

  let best:
    | { entry: number; image: Buffer; area: number; depth: number }
    | undefined;
  let hasCoreHeader = false;
  for (let entry = headerSize; entry < dataStart; entry += entrySize) {
    const size = bytes.readUInt32LE(entry + 8);
    const offset = bytes.readUInt32LE(entry + 12);
    if (offset < dataStart || offset + size > bytes.length) continue;

    const image = bytes.subarray(offset, offset + size);
    const metrics = icoImageSize(image);
    if (!metrics || metrics.area <= 0) continue;
    hasCoreHeader ||= image.readUInt32LE(0) === 12;
    if (
      !best ||
      metrics.area > best.area ||
      (metrics.area === best.area && metrics.depth > best.depth)
    ) {
      best = { entry, image, ...metrics };
    }
  }
  // ImageScript recognizes fewer DIB headers in the first entry than in later
  // entries. Keep its ordinary multi-image path unless CORE needs a correction.
  if (!hasCoreHeader || !best) return bytes;
  if (best.area > MAX_ICON_PIXELS)
    throw new Error('ICO exceeds the pixel limit');

  const needsProbe =
    !best.image.subarray(0, 8).equals(PNG_SIGNATURE) &&
    ![12, 40, 52, 56, 108, 124].includes(best.image.readUInt32LE(0));
  if (needsProbe && best.area === 1) return bytes; // No larger image to select.

  // Remove competing CORE entries before ImageScript ranks the images.
  const selectedCount = needsProbe ? 2 : 1;
  const directorySize = headerSize + selectedCount * entrySize;
  const imageOffset = directorySize + (needsProbe ? 48 : 0);
  const selected = Buffer.alloc(imageOffset + Math.max(24, best.image.length));
  bytes.copy(selected, 0, 0, headerSize);
  selected.writeUInt16LE(selectedCount, 4);
  if (needsProbe) writeIcoProbe(selected, directorySize);
  const entry = directorySize - entrySize;
  bytes.copy(selected, entry, best.entry, best.entry + entrySize);
  selected.writeUInt32LE(imageOffset, entry + 12);
  best.image.copy(selected, imageOffset);
  return selected;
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
  const source = format === 'ico' ? largestIcoImage(bytes) : bytes;
  const image = await Image.decode(source, { maxPixels: MAX_ICON_PIXELS });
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

async function imageFromPixels(
  pixels: IconPixels,
): Promise<import('imagescript').Image> {
  const { Image } = await import('imagescript');
  const image = new Image(pixels.width, pixels.height);
  image.bitmap = pixels.data;
  return image;
}

async function squareIcon(
  pixels: IconPixels,
  size: number,
): Promise<import('imagescript').Image> {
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
