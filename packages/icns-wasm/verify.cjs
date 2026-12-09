'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { PNG } = require('pngjs');
const { decodeTrayPng } = require(resolve(process.argv[3]));

const fixtures = process.argv[2];
const inputs = {};
const output = {};

for (const name of ['legacy', 'argb', 'png', 'jp2']) {
  inputs[name] = readFileSync(join(fixtures, name + '.icns'));
  output[name] = decodeTrayPng(inputs[name]);
  assert(Buffer.isBuffer(output[name]));
  const png = PNG.sync.read(output[name]);
  assert.deepEqual([png.width, png.height], [256, 256], name);

  const pixel = (x, y) => {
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
    `${name} edge: ${boundary}`,
  );
  console.log(`${name}: ${png.width}x${png.height}, alpha ${alphas.join('/')}`);
}

function record(type, ...parts) {
  const header = Buffer.alloc(8);
  header.write(type, 0, 4, 'ascii');
  header.writeUInt32BE(
    8 + parts.reduce((bytes, part) => bytes + part.length, 0),
    4,
  );
  return Buffer.concat([header, ...parts]);
}

function family(...elements) {
  return record('icns', ...elements);
}

const exact = inputs.jp2.subarray(8);
const retina = inputs.png.subarray(8);
const legacy = inputs.legacy.subarray(8);
assert.deepEqual(decodeTrayPng(family(legacy, retina, exact)), output.jp2);

const badExact = Buffer.from(exact);
badExact.fill(0, 8);
assert.deepEqual(decodeTrayPng(family(badExact, retina)), output.png);
assert.deepEqual(decodeTrayPng(family(badExact, exact, retina)), output.jp2);

const mismatchedPng = Buffer.from(retina);
mismatchedPng.writeUInt32BE(513, 24);
assert.throws(
  () => decodeTrayPng(family(mismatchedPng)),
  /embedded image dimensions do not match/,
);
assert.deepEqual(decodeTrayPng(family(mismatchedPng, legacy)), output.legacy);
assert.throws(
  () =>
    decodeTrayPng(family(...Array(257).fill(record('test', Buffer.alloc(0))))),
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

const rectangular = family(
  record('icm8', Buffer.alloc(16 * 12)),
  record('icm#', Buffer.alloc(48, 255)),
);
const padded = PNG.sync.read(decodeTrayPng(rectangular));
const alphaAt = (x, y) => padded.data[(y * padded.width + x) * 4 + 3];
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
console.log(
  'Frame selection, fallback, transparent padding, and invalid input checks passed',
);
