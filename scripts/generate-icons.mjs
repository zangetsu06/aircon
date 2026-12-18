import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import path from 'node:path';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function blend(dst, idx, r, g, b, a) {
  const alpha = clamp01(a);
  if (alpha <= 0) return;
  const inv = 1 - alpha;
  dst[idx] = Math.round(r * alpha + dst[idx] * inv);
  dst[idx + 1] = Math.round(g * alpha + dst[idx + 1] * inv);
  dst[idx + 2] = Math.round(b * alpha + dst[idx + 2] * inv);
  dst[idx + 3] = 255;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = size / 512;
  const cx = 256;
  const cy = 256;

  const segments = [
    [256, 154, 256, 358],
    [154, 256, 358, 256],
    [298, 196, 256, 238],
    [214, 196, 256, 238],
    [298, 316, 256, 274],
    [214, 316, 256, 274],
    [196, 214, 238, 256],
    [196, 298, 238, 256],
    [316, 214, 274, 256],
    [316, 298, 274, 256],
  ];

  const halfRing = 10;
  const halfStroke = 9;
  const aa = 1.4 / scale;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / scale;
      const y = (py + 0.5) / scale;
      const idx = (py * size + px) * 4;

      const t = clamp01((x + y) / 1024);
      rgba[idx] = Math.round(15 * (1 - t) + 9 * t);
      rgba[idx + 1] = Math.round(23 * (1 - t) + 13 * t);
      rgba[idx + 2] = Math.round(42 * (1 - t) + 22 * t);
      rgba[idx + 3] = 255;

      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const ringDist = Math.abs(r - 168);
      if (ringDist < halfRing + aa) {
        const cov = clamp01((halfRing + aa - ringDist) / aa);
        blend(rgba, idx, 30, 41, 59, cov);

        const angle = Math.atan2(dy, dx);
        const inGap = angle > Math.PI * 0.28 && angle < Math.PI * 0.72;
        if (!inGap) {
          const arcT = clamp01((x + y) / 1024);
          const ar = Math.round(56 * (1 - arcT) + 2 * arcT);
          const ag = Math.round(189 * (1 - arcT) + 132 * arcT);
          const ab = Math.round(248 * (1 - arcT) + 199 * arcT);
          blend(rgba, idx, ar, ag, ab, cov);
        }
      }

      let minSeg = Infinity;
      for (const [ax, ay, bx, by] of segments) {
        const d = distToSegment(x, y, ax, ay, bx, by);
        if (d < minSeg) minSeg = d;
      }
      if (minSeg < halfStroke + aa) {
        const cov = clamp01((halfStroke + aa - minSeg) / aa);
        blend(rgba, idx, 224, 242, 254, cov);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const outDir = path.resolve(process.cwd(), 'public/icons');
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'icon-192.png'), renderIcon(192));
writeFileSync(path.join(outDir, 'icon-512.png'), renderIcon(512));
writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIcon(180));
