'use strict';

const { decodeTrayPng } = require('./icns.js');

exports.decodeTrayPng = (input) => {
  if (!(input instanceof Uint8Array)) {
    throw new TypeError('Expected ICNS bytes as a Buffer or Uint8Array');
  }
  if (input.byteLength > 16 * 1024 * 1024) {
    throw new RangeError('ICNS input exceeds 16 MiB');
  }
  const png = decodeTrayPng(input);
  return Buffer.from(png.buffer, png.byteOffset, png.byteLength);
};
