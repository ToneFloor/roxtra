// Dependency-free PNG generator: ROXTRA mark = flat brand-red (#c8161d) rounded square with a heavy white "R", no gradient.
// Strokes are >= 0.11 of the icon so the R stays crisp at 16 px (see docs/port/DESIGN.md).
import zlib from "node:zlib";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

// The R in unit coordinates: stem, top + middle bars, a half-ring bowl on the right, and a diagonal leg.
const segDist = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - ax - t * dx, py - ay - t * dy); };
function isR(u, v) {
  if (u >= 0.31 && u <= 0.43 && v >= 0.24 && v <= 0.77) return true;       // stem
  if (u >= 0.31 && u <= 0.52 && ((v >= 0.24 && v <= 0.35) || (v >= 0.45 && v <= 0.56))) return true; // bars
  const d = Math.hypot(u - 0.52, v - 0.40);                                  // bowl (right half only)
  if (u >= 0.52 && d <= 0.16 && d >= 0.05) return true;
  return segDist(u, v, 0.53, 0.55, 0.70, 0.77) <= 0.062;                     // leg
}

export function makeIcon(size) {
  const SS = 4, W = size * SS; // supersample for smooth edges
  const px = Buffer.alloc(size * size * 4);
  const R = W * 0.22;
  const inside = (x, y) => { // rounded square
    const dx = Math.max(R - x, 0, x - (W - R)), dy = Math.max(R - y, 0, y - (W - R));
    return dx * dx + dy * dy <= R * R;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0, r = 0, g = 0, b = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = x * SS + sx + 0.5, Y = y * SS + sy + 0.5;
      if (!inside(X, Y)) continue;
      const u = X / W, v = Y / W;
      const ink = isR(u, v);
      const cr = ink ? 255 : 200, cg = ink ? 255 : 22, cb = ink ? 255 : 29;
      a++; r += cr; g += cg; b += cb;
    }
    const n = SS * SS, i = (y * size + x) * 4;
    if (a) { px[i] = r / a; px[i + 1] = g / a; px[i + 2] = b / a; px[i + 3] = (a / n) * 255; }
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
