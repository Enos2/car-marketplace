// =============================================================
// FILE: frontend/scripts/makeIcons.mjs
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run make:icons` draws the Rotavo "R" mark (same shapes and colours
//   as public/favicon.svg) into square PNG icons that phones need for
//   "Add to Home screen":
//     public/icon-192.png            192 x 192, full square
//     public/icon-512.png            512 x 512, full square
//     public/icon-maskable-512.png   512 x 512, mark kept inside the
//                                    "safe zone" so round or squircle
//                                    masks never cut it off
//   It needs nothing installed: it uses only Node's built-in modules and
//   draws the shapes itself (4x4 smoothing per pixel). Run it once and
//   whenever the favicon changes; the PNGs are ordinary files you commit.
// =============================================================

import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BG = [0x15, 0x19, 0x1f];
const WHITE = [0xf6, 0xf5, 0xf2];
const RED = [0xe2, 0x4a, 0x35];
const HALF = 3.6 / 2; // stroke half-width in the 32-unit drawing

// Distance from point (x, y) to the line a-b, or Infinity past either end
// (flat "butt" ends, like the stroke-linecap in favicon.svg).
function distSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
  if (t < 0 || t > 1) return Infinity;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

// Which colour is at a point of the 32 x 32 drawing (or null for background).
function colourAt(x, y) {
  // vermilion leg
  if (distSegment(x, y, 16.2, 17.5, 22.6, 25.7) <= HALF) return RED;
  // stem
  if (distSegment(x, y, 11, 6.5, 11, 25.5) <= HALF) return WHITE;
  // bowl: top bar, half circle on the right, bottom bar
  if (distSegment(x, y, 11, 8.3, 18.2, 8.3) <= HALF) return WHITE;
  if (distSegment(x, y, 11, 17.5, 18.2, 17.5) <= HALF) return WHITE;
  if (x >= 18.2) {
    const r = Math.hypot(x - 18.2, y - 12.9);
    if (Math.abs(r - 4.6) <= HALF) return WHITE;
  }
  return null;
}

/** Pixels of an icon: `size` px square; the 32-unit mark is scaled by `markScale` and centred. */
export function drawIcon(size, markScale) {
  const px = Buffer.alloc(size * size * 4);
  const unit = (size * markScale) / 32;
  const offset = (size - size * markScale) / 2;
  const N = 4;
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      let r = 0; let g = 0; let b = 0;
      for (let sj = 0; sj < N; sj += 1) {
        for (let si = 0; si < N; si += 1) {
          const x = (i + (si + 0.5) / N - offset) / unit;
          const y = (j + (sj + 0.5) / N - offset) / unit;
          const c = colourAt(x, y) || BG;
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const o = (j * size + i) * 4;
      px[o] = Math.round(r / (N * N));
      px[o + 1] = Math.round(g / (N * N));
      px[o + 2] = Math.round(b / (N * N));
      px[o + 3] = 255;
    }
  }
  return px;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** A PNG file (RGBA, 8 bit) from raw pixels. */
export function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    rows[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Only write files when run as a script (so the file can be imported safely).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
  mkdirSync(publicDir, { recursive: true });
  const jobs = [
    ['icon-192.png', 192, 0.78],
    ['icon-512.png', 512, 0.78],
    ['icon-maskable-512.png', 512, 0.56],
  ];
  for (const [name, size, scale] of jobs) {
    writeFileSync(join(publicDir, name), encodePng(size, drawIcon(size, scale)));
    console.log(`wrote public/${name}`);
  }
}

// =============================================================
// END OF FILE: frontend/scripts/makeIcons.mjs
// PROJECT: Rotavo Motors
// =============================================================