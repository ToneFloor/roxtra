// Dependency-free PNG generator: gradient rounded square with a white "orbit" ring + dot.
import zlib from "node:zlib";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

export function makeIcon(size) {
  const SS = 3, W = size * SS; // supersample for smooth edges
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
      const t = (X + Y) / (2 * W);
      let cr = 124 + (62 - 124) * t, cg = 92 + (198 - 92) * t, cb = 255;
      const d = Math.hypot(X - W / 2, Y - W / 2);
      const ring = Math.abs(d - W * 0.27) < W * 0.055;
      const dot = Math.hypot(X - W * 0.69, Y - W * 0.31) < W * 0.09;
      if (ring || dot) { cr = cg = cb = 255; }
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
