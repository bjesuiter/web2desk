'use strict';

const {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readSync,
} = require('node:fs');
const { decodeTrayPng, validateIcnsContainer } = require('./icns.js');
const maxBytes = 16 * 1024 * 1024;

exports.decodeTrayPng = (input) => {
  if (!(input instanceof Uint8Array)) {
    throw new TypeError('Expected ICNS bytes as a Buffer or Uint8Array');
  }
  if (input.byteLength > maxBytes) {
    throw new RangeError('ICNS input exceeds 16 MiB');
  }
  const png = decodeTrayPng(input);
  return Buffer.from(png.buffer, png.byteOffset, png.byteLength);
};

function readIcon(file) {
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new Error('ICNS input is not a regular file');
    if (stat.size > maxBytes) throw new RangeError('ICNS input exceeds 16 MiB');

    // Read one extra byte to detect growth without following an unbounded file.
    const input = Buffer.alloc(stat.size + 1);
    let length = 0;
    while (length < input.length) {
      const count = readSync(fd, input, length, input.length - length, null);
      if (count === 0) break;
      length += count;
    }
    if (length !== stat.size)
      throw new Error('ICNS input changed while reading');
    return input.subarray(0, length);
  } finally {
    closeSync(fd);
  }
}

if (require.main === module) {
  try {
    let input;
    try {
      input = readIcon(process.argv[2]);
      validateIcnsContainer(input);
    } catch (error) {
      if (!(error instanceof RangeError)) process.exitCode = 2;
      throw error;
    }
    process.stdout.write(exports.decodeTrayPng(input));
  } catch (error) {
    console.error(error.message);
    process.exitCode ??= 1;
  }
}
