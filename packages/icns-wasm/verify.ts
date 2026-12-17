import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
const decoderPath = resolve(process.argv[3]);
const { decodeIcnsRgba, decodeTrayPng } = (await import(decoderPath)) as {
  decodeIcnsRgba: (input: Uint8Array) => Buffer;
  decodeTrayPng: (input: unknown) => Buffer;
};

const fixtures = process.argv[2];
const inputs: Record<string, Buffer> = {};
const output: Record<string, Buffer> = {};
const rawOutput: Record<string, Buffer> = {};

const sizes = { legacy: 16, argb: 32, png: 512, jp2: 256 };
for (const [name, size] of Object.entries(sizes)) {
  inputs[name] = readFileSync(join(fixtures, name + '.icns'));
  rawOutput[name] = decodeIcnsRgba(inputs[name]);
  const raw = rawOutput[name];
  assert(Buffer.isBuffer(raw));
  assert.deepEqual(
    [raw.readUInt32LE(0), raw.readUInt32LE(4)],
    [size, size],
    name,
  );
  assert.equal(raw.length, 8 + size * size * 4, name);
  assert.deepEqual(
    [size / 8, (size * 3) / 8, (size * 3) / 4].map((x) => raw[8 + x * 4 + 3]),
    [0, 128, 255],
    name,
  );
  output[name] = decodeTrayPng(inputs[name]);
  assert(Buffer.isBuffer(output[name]));
  const png = PNG.sync.read(output[name]);
  assert.deepEqual([png.width, png.height], [256, 256], name);

  const pixel = (x: number, y: number): number[] => {
    const offset = (y * png.width + x) * 4;
    return [...png.data.subarray(offset, offset + 4)];
  };
  const alphas = [32, 96, 192].map((x) => pixel(x, 128)[3]);
  assert.deepEqual(alphas, [0, 128, 255], name);
  assert.deepEqual(pixel(192, 128), [192, 64, 32, 255], name);
  const boundary = pixel(63, 128);
  if (name === 'legacy' || name === 'argb') assert(boundary[3] > 0, name);
  assert(
    boundary[3] < 128 && (boundary[3] === 0 || boundary[2] <= 34),
    `${name} edge: ${boundary.join(',')}`,
  );
  console.log(`${name}: ${png.width}x${png.height}, alpha ${alphas.join('/')}`);
}

function record(type: string, ...parts: Buffer[]): Buffer {
  const header = Buffer.alloc(8);
  header.write(type, 0, 4, 'ascii');
  header.writeUInt32BE(
    8 + parts.reduce((bytes, part) => bytes + part.length, 0),
    4,
  );
  return Buffer.concat([header, ...parts]);
}

function family(...elements: Buffer[]): Buffer {
  return record('icns', ...elements);
}

const exact = inputs.jp2.subarray(8);
const retina = inputs.png.subarray(8);
const legacy = inputs.legacy.subarray(8);
assert.deepEqual(decodeTrayPng(family(legacy, retina, exact)), output.jp2);
assert.deepEqual(decodeIcnsRgba(family(legacy, exact, retina)), rawOutput.png);

const badExact = Buffer.from(exact);
badExact.fill(0, 8);
assert.deepEqual(decodeTrayPng(family(badExact, retina)), output.png);
assert.deepEqual(decodeTrayPng(family(badExact, exact, retina)), output.jp2);
assert.deepEqual(decodeIcnsRgba(family(badExact, legacy)), rawOutput.legacy);

const mismatchedPng = Buffer.from(retina);
mismatchedPng.writeUInt32BE(513, 24);
assert.throws(
  () => decodeTrayPng(family(mismatchedPng)),
  /embedded image dimensions do not match/,
);
assert.deepEqual(decodeTrayPng(family(mismatchedPng, legacy)), output.legacy);
assert.throws(
  () =>
    decodeTrayPng(
      family(...Array<Buffer>(257).fill(record('test', Buffer.alloc(0)))),
    ),
  /256 element limit/,
);

const first = new PNG({ width: 512, height: 512 });
first.data.fill(255);
const firstChunk = record('ic09', PNG.sync.write(first));
assert.equal(
  PNG.sync.read(decodeTrayPng(family(firstChunk, retina))).data[3],
  255,
);
assert.deepEqual(decodeTrayPng(family(retina, firstChunk)), output.png);
assert.equal(decodeIcnsRgba(family(firstChunk, retina))[11], 255);
assert.deepEqual(decodeIcnsRgba(family(retina, firstChunk)), rawOutput.png);

const rectangular = family(
  record('icm8', Buffer.alloc(16 * 12)),
  record('icm#', Buffer.alloc(48, 255)),
);
const padded = PNG.sync.read(decodeTrayPng(rectangular));
const alphaAt = (x: number, y: number): number =>
  padded.data[(y * padded.width + x) * 4 + 3];
assert.deepEqual([padded.width, padded.height], [256, 256]);
assert.deepEqual(
  [31, 32, 223, 224].map((y) => alphaAt(128, y)),
  [0, 255, 255, 0],
);

const invalidLength = Buffer.from(inputs.legacy);
invalidLength.writeUInt32BE(0x7fffffff, 12);
assert.throws(
  () => decodeTrayPng(invalidLength),
  /Invalid ICNS element length/,
);
assert.throws(
  () => decodeTrayPng(family(badExact)),
  /no decodable representation.*ic08/,
);
assert.throws(
  () => decodeTrayPng(Buffer.from('not an icon')),
  /Invalid ICNS header/,
);
assert.throws(() => decodeTrayPng('icon.icns'), TypeError);
assert.throws(
  () => decodeTrayPng(new Uint8Array(16 * 1024 * 1024 + 1)),
  RangeError,
);
const legacyPath = join(fixtures, 'legacy.icns');
assert.deepEqual(
  execFileSync('node', [decoderPath, legacyPath, '--rgba']),
  rawOutput.legacy,
);
const work = mkdtempSync(join(tmpdir(), 'icns-verify-'));
try {
  const file = join(work, 'missing-pixels.icns');
  writeFileSync(file, family(badExact));
  const validate = (): import('node:child_process').SpawnSyncReturns<Buffer> =>
    spawnSync('node', [decoderPath, file, '--validate']);
  const valid = validate();
  assert.equal(valid.status, 0, valid.stderr.toString());
  assert.equal(valid.stdout.length, 0);

  writeFileSync(file, invalidLength);
  const invalid = validate();
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr.toString(), /Invalid ICNS element length/);
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(
  'Frame selection, fallback, transparent padding, and invalid input checks passed',
);
