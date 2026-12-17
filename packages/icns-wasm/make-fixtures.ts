import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';

function record(type: string, ...parts: Buffer[]): Buffer {
  const header = Buffer.alloc(8);
  header.write(type, 0, 4, 'ascii');
  header.writeUInt32BE(
    8 + parts.reduce((bytes, part) => bytes + part.length, 0),
    4,
  );
  return Buffer.concat([header, ...parts]);
}

function save(name: string, ...elements: Buffer[]): void {
  writeFileSync(
    join(import.meta.dirname, 'fixtures', name + '.icns'),
    record('icns', ...elements),
  );
}

function raster(size: number): PNG {
  const png = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      if (x < size / 4) {
        png.data.set([0, 0, 255, 0], offset);
      } else {
        png.data.set([192, 64, 32, x < size / 2 ? 128 : 255], offset);
      }
    }
  }
  return png;
}

// Both packed formats use planar repeat runs of 3 to 130 bytes.
function rle(data: Buffer, channels: number[]): Buffer {
  const result = [];
  for (const channel of channels) {
    for (let start = channel; start < data.length;) {
      let count = 1;
      while (
        count < 130 &&
        start + count * 4 < data.length &&
        data[start + count * 4] === data[start]
      ) {
        count++;
      }
      if (count < 3) throw new Error('Fixture should contain only repeat runs');
      result.push(count + 125, data[start]);
      start += count * 4;
    }
  }
  return Buffer.from(result);
}

const legacy = raster(16).data;
const mask = legacy.filter((_, offset) => offset % 4 === 3);
save(
  'legacy',
  record('is32', rle(legacy, [0, 1, 2])),
  record('s8mk', Buffer.from(mask)),
);
save(
  'argb',
  record('ic05', Buffer.from('ARGB'), rle(raster(32).data, [3, 0, 1, 2])),
);
save('png', record('ic14', PNG.sync.write(raster(512))));

const work = mkdtempSync(join(tmpdir(), 'icns-fixture-'));
try {
  const pngPath = join(work, 'alpha.png');
  const jp2Path = join(work, 'alpha.jp2');
  writeFileSync(pngPath, PNG.sync.write(raster(256)));
  execFileSync('opj_compress', ['-i', pngPath, '-o', jp2Path, '-mct', '0'], {
    stdio: 'inherit',
  });
  save('jp2', record('ic08', readFileSync(jp2Path)));
} finally {
  rmSync(work, { recursive: true, force: true });
}
