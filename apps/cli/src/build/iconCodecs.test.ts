import { decodeIcon, encodeIco, encodeTrayPng } from './iconCodecs';

function webpChunk(tag: string, data: Buffer): Buffer {
  const bytes = Buffer.alloc(20 + data.length + (data.length % 2));
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WEBP', 8);
  bytes.write(tag, 12);
  bytes.writeUInt32LE(data.length, 16);
  data.copy(bytes, 20);
  return bytes;
}

function mixedIco(
  frames: { width: number; height: number; depth: number; bytes: Buffer }[],
): Buffer {
  const directory = Buffer.alloc(6 + frames.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(frames.length, 4);
  let offset = directory.length;
  for (const [index, frame] of frames.entries()) {
    const entry = 6 + index * 16;
    directory[entry] = frame.width;
    directory[entry + 1] = frame.height;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(frame.depth, entry + 6);
    directory.writeUInt32LE(frame.bytes.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += frame.bytes.length;
  }
  return Buffer.concat([directory, ...frames.map((frame) => frame.bytes)]);
}

function coreDib(): Buffer<ArrayBuffer> {
  const dib = Buffer.alloc(24);
  dib.writeUInt32LE(12, 0); // BITMAPCOREHEADER length
  dib.writeUInt16LE(2, 4);
  dib.writeUInt16LE(2, 6); // One color row and one AND-mask row
  dib.writeUInt16LE(1, 8);
  dib.writeUInt16LE(24, 10);
  dib.set([255, 0, 0, 255, 0, 0], 12);
  return dib;
}

describe('portable icon codecs', () => {
  test.each([
    ['VP8X', Buffer.from([2, 0, 0, 0, 0, 0, 0, 0, 0, 0])],
    ['ANIM', Buffer.alloc(6)],
    ['ANMF', Buffer.alloc(16)],
  ])(
    'rejects animated WebP indicated by %s before decoding',
    async (tag, data) => {
      await expect(decodeIcon(webpChunk(tag, data))).rejects.toThrow(
        'Animated WebP icons',
      );
    },
  );

  test('rejects a WebP chunk extending beyond the RIFF container', async () => {
    const bytes = webpChunk('VP8X', Buffer.alloc(10));
    bytes.writeUInt32LE(12, 16);
    await expect(decodeIcon(bytes)).rejects.toThrow('Truncated WebP chunk');
  });

  test('decodes the largest ICO representation even when a smaller one comes first', async () => {
    const bytes = await encodeIco({
      width: 1,
      height: 1,
      data: Uint8Array.of(255, 0, 0, 128),
    });

    expect(bytes.readUInt16LE(4)).toBe(4);
    expect(bytes[6]).toBe(16);
    const image = await decodeIcon(bytes);
    expect([image.width, image.height, ...image.data.subarray(0, 4)]).toEqual([
      256, 256, 255, 0, 0, 128,
    ]);
  });

  test('ranks a legacy CORE DIB using its actual dimensions', async () => {
    const { Image } = await import('imagescript');
    const png = Buffer.from(
      await new Image(32, 32).fill(0xff0000ff).encodePNG(),
    );
    const { width, height, data } = await decodeIcon(
      mixedIco([
        { width: 2, height: 1, depth: 24, bytes: coreDib() },
        { width: 32, height: 32, depth: 32, bytes: png },
      ]),
    );
    expect([width, height, ...data.subarray(0, 4)]).toEqual([
      32, 32, 255, 0, 0, 255,
    ]);
  });

  test.each([false, true])(
    'selects the largest OS/2 DIB with CORE present=%s',
    async (includeCore) => {
      const { Image } = await import('imagescript');
      const png = Buffer.from(
        await new Image(1, 1).fill(0xff0000ff).encodePNG(),
      );
      const dib = Buffer.alloc(40);
      dib.writeUInt32LE(16, 0); // Short OS/2 bitmap header
      dib.writeUInt32LE(2, 4);
      dib.writeUInt32LE(4, 8);
      dib.writeUInt16LE(1, 12);
      dib.writeUInt16LE(24, 14);
      dib.set([0, 255, 0, 0, 255, 0], 16);
      dib.set([0, 255, 0, 0, 255, 0], 24);

      const frames = [
        { width: 1, height: 1, depth: 32, bytes: png },
        { width: 2, height: 2, depth: 24, bytes: dib },
      ];
      if (includeCore)
        frames.push({ width: 2, height: 1, depth: 24, bytes: coreDib() });
      const { width, height, data } = await decodeIcon(mixedIco(frames));
      expect([width, height, ...data.subarray(0, 4)]).toEqual([
        2, 2, 0, 255, 0, 255,
      ]);
    },
  );

  test('uses the legacy AND mask when a 32-bit ICO has no alpha values', async () => {
    const bytes = Buffer.alloc(74);
    bytes.writeUInt16LE(1, 2); // ICO type
    bytes.writeUInt16LE(1, 4); // One directory entry
    bytes.set([2, 1], 6);
    bytes.writeUInt16LE(1, 10); // One color plane
    bytes.writeUInt16LE(32, 12);
    bytes.writeUInt32LE(52, 14);
    bytes.writeUInt32LE(22, 18);
    bytes.writeUInt32LE(40, 22); // BITMAPINFOHEADER length
    bytes.writeUInt32LE(2, 26);
    bytes.writeUInt32LE(2, 30); // Combined bitmap and mask height
    bytes.writeUInt16LE(1, 34);
    bytes.writeUInt16LE(32, 36);
    bytes.set([0, 0, 255, 0, 0, 255, 0, 0], 62);
    bytes[70] = 0x80; // The first pixel is transparent, the second is opaque.

    const { width, height, data } = await decodeIcon(bytes);
    expect([width, height, data[3], data[7]]).toEqual([2, 1, 0, 255]);
  });

  test('pads a non-square tray icon and preserves alpha inside the image', async () => {
    const png = await encodeTrayPng({
      width: 2,
      height: 1,
      data: Uint8Array.of(255, 0, 0, 128, 255, 0, 0, 128),
    });

    const { width, height, data } = await decodeIcon(png);
    expect([width, height]).toEqual([256, 256]);
    expect(data[3]).toBe(0);
    expect(data[(128 * width + 128) * 4 + 3]).toBe(128);
  });
});
