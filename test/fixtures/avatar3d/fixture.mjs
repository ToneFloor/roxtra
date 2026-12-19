// Synthetic but realistic Roblox 3D-thumbnail fixture for the viewer tests (MOCK data, generated here, nothing recorded).
// Mirrors the real shape found on 2026-12-15 (docs/port/specs/avatar3d.md): OBJ `v` lines carry 7 numbers
// (x y z r g b a), several `usemtl` groups, `vt`/`vn`, an MTL with map_Kd textures, the model sits ~100 units up.
// Deliberately mixed: torso/limbs have `vn` (flat boxes), head and hair have NONE (the viewer must compute smooth
// normals), hair has vertex colours, the visor is see-through (d 0.45) and listed before the head so sorting matters.
import zlib from "node:zlib";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
export function png(w, h, fn) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b, a = 255] = fn(x, y); const o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a; } }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const noise = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };

// ── textures ──
const ORANGE = [224, 116, 42];
export const textures = {
  tex_shirt: png(256, 256, (x, y) => { // left half plain orange (sides/back), right half: front print (white band + dark badge)
    const n = (noise(x, y) - 0.5) * 14;
    let c = ORANGE;
    if (x >= 128) {
      if (Math.abs((y - 140) - 0.0 * x) < 14) c = [245, 245, 240];
      if (Math.hypot(x - 192, y - 80) < 26) c = [28, 30, 40];
      if (Math.hypot(x - 192, y - 80) < 14) c = [236, 200, 60];
    }
    return [c[0] + n, c[1] + n, c[2] + n];
  }),
  tex_pants: png(128, 128, (x, y) => { const n = (noise(x, y) - 0.5) * 30 + (y % 16 === 0 ? -14 : 0); return [44 + n, 72 + n, 122 + n]; }),
  tex_face: png(256, 256, (x, y) => { // spherical map: front (z+) is the middle; skin with eyes, brows and a smile
    let c = [226, 168, 118];
    const u = x / 256, v = y / 256;
    for (const ex of [0.455, 0.545]) { if (Math.hypot((u - ex) * 2.2, v - 0.46) < 0.035) c = [250, 250, 250]; if (Math.hypot((u - ex) * 3.2, v - 0.46) < 0.02) c = [30, 24, 20]; if (Math.abs(v - 0.40) < 0.007 && Math.abs(u - ex) < 0.026) c = [86, 52, 30]; }
    const dm = Math.hypot((u - 0.5) * 2.4, (v - 0.62) * 1.2); if (Math.abs(dm - 0.08) < 0.012 && v > 0.62) c = [120, 40, 40];
    return c;
  }),
};

// ── geometry ──
class Obj {
  constructor(yOff) { this.yOff = yOff; this.lines = []; this.nv = 0; this.nt = 0; this.nn = 0; this.tris = 0; this.mats = []; }
  v(x, y, z, col = [1, 1, 1, 1]) { this.lines.push(`v ${x.toFixed(5)} ${(y + this.yOff).toFixed(5)} ${z.toFixed(5)} ${col.map((c) => c.toFixed(4)).join(" ")}`); return ++this.nv; }
  vt(u, v) { this.lines.push(`vt ${u.toFixed(5)} ${v.toFixed(5)}`); return ++this.nt; }
  vn(x, y, z) { this.lines.push(`vn ${x} ${y} ${z}`); return ++this.nn; }
  mat(name) { this.lines.push(`usemtl ${name}`); }
  group(name) { this.lines.push(`g ${name}`); }
  f(...corners) { this.lines.push(`f ${corners.map((c) => c.join("/")).join(" ")}`); this.tris += corners.length - 2; }
  text() { return this.lines.join("\n") + "\n"; }
}
const FACES = [ // normal, 4 corners (counter-clockwise seen from outside), uv rect key
  { n: [0, 0, 1], k: "front", c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], k: "back", c: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
  { n: [1, 0, 0], k: "side", c: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [-1, 0, 0], k: "side", c: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 1, 0], k: "top", c: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [0, -1, 0], k: "top", c: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
];
function box(o, [cx, cy, cz], [sx, sy, sz], uv = {}, withN = true) {
  const rect = (k) => uv[k] ?? uv.all ?? [0, 0, 1, 1];
  for (const F of FACES) {
    const n = withN ? o.vn(...F.n) : 0;
    const [u0, v0, u1, v1] = rect(F.k);
    const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    o.f(...F.c.map((p, i) => {
      const vi = o.v(cx + p[0] * sx / 2, cy + p[1] * sy / 2, cz + p[2] * sz / 2), ti = o.vt(...uvs[i]);
      return withN ? [vi, ti, n] : [vi, ti];
    }));
  }
}
/** Latitude band of an ellipsoid; the front (+z) sits at u = 0.5 so a face texture lands there. No vn written. */
function ellipsoid(o, [cx, cy, cz], [rx, ry, rz], { lat0 = -90, lat1 = 90, seg = 28, ring = 18, vcol = null, scale = 1 } = {}) {
  const rows = [];
  for (let j = 0; j <= ring; j++) {
    const lat = ((lat0 + (lat1 - lat0) * (j / ring)) * Math.PI) / 180;
    const row = [];
    for (let i = 0; i <= seg; i++) {
      const lon = (i / seg - 0.5) * Math.PI * 2;
      const x = Math.sin(lon) * Math.cos(lat) * rx * scale, z = Math.cos(lon) * Math.cos(lat) * rz * scale, y = Math.sin(lat) * ry * scale;
      const vi = i === seg ? row[0][0] : o.v(cx + x, cy + y, cz + z, vcol ? vcol(Math.sin(lat)) : undefined); // the seam shares the position, not the uv
      row.push([vi, o.vt(i / seg, 1 - (Math.sin(lat) + 1) / 2)]);
    }
    rows.push(row);
  }
  for (let j = 0; j < ring; j++) for (let i = 0; i < seg; i++) {
    const A = rows[j][i], B = rows[j][i + 1], C = rows[j + 1][i + 1], D = rows[j + 1][i];
    o.f(A, B, C, D); // counter-clockwise seen from outside (lon grows toward +x, lat grows up)
  }
}

/** A multi-group, textured avatar. yOff lifts it ~100 units like the real thumbnails. */
/** `handles`: also two accessory parts the way Roblox names them (`g Handle1` a cap on the head, `g Handle2` glasses), for the avatar editor. */
export function makeAvatarFixture({ yOff = 100, name = "fixture", handles = false } = {}) {
  const o = new Obj(yOff);
  const shirtFront = [0.5, 0.0, 1.0, 1.0], shirtPlain = [0.02, 0.02, 0.48, 0.48];
  const skinRect = [0, 0, 1, 1];
  o.group("Visor"); o.mat("glass");
  box(o, [0, 4.78, 0.62], [1.28, 0.26, 0.1], { all: skinRect }, true);
  o.group("Head"); o.mat("face");
  ellipsoid(o, [0, 4.65, 0], [0.62, 0.66, 0.6]); // no vn: smooth normals are computed by the viewer
  o.group("Hair"); o.mat("hair");
  ellipsoid(o, [0, 4.7, -0.02], [0.62, 0.68, 0.62], { lat0: 12, lat1: 90, scale: 1.07, vcol: (s) => { const t = Math.max(0, Math.min(1, s)); return [0.28 + 0.5 * t, 0.17 + 0.3 * t, 0.1 + 0.12 * t, 1]; } });
  o.group("Torso"); o.mat("shirt");
  box(o, [0, 3.0, 0], [2.0, 2.0, 1.0], { front: shirtFront, all: shirtPlain });
  o.group("Arms"); o.mat("sleeve");
  for (const x of [-1.5, 1.5]) box(o, [x, 3.5, 0], [1.0, 1.0, 1.0], { all: shirtPlain });
  o.mat("skin");
  for (const x of [-1.5, 1.5]) box(o, [x, 2.5, 0], [1.0, 1.0, 1.0], { all: skinRect });
  o.group("Legs"); o.mat("pants");
  for (const x of [-0.5, 0.5]) box(o, [x, 1.1, 0], [1.0, 1.8, 1.0], { all: [0, 0, 1, 1] });
  o.group("Shoes"); o.mat("shoe");
  for (const x of [-0.5, 0.5]) box(o, [x, 0.1, 0.06], [1.02, 0.2, 1.14], { all: skinRect });
  if (handles) {
    o.group("Handle1"); o.mat("cap");
    box(o, [0, 5.45, 0], [1.4, 0.5, 1.4], { all: skinRect });
    o.group("Handle2"); o.mat("shoe");
    box(o, [0, 4.72, 0.66], [1.0, 0.18, 0.12], { all: skinRect });
  }
  const mtl = [
    "newmtl glass\nKd 0.12 0.22 0.42\nd 0.45",
    "newmtl face\nKd 1 1 1\nmap_Kd tex_face",
    "newmtl hair\nKd 1 1 1",
    "newmtl shirt\nKd 1 1 1\nmap_Kd tex_shirt",
    "newmtl sleeve\nKd 1 1 1\nmap_Kd tex_shirt",
    "newmtl skin\nKd 0.886 0.659 0.463",
    "newmtl pants\nKd 1 1 1\nmap_Kd tex_pants",
    "newmtl shoe\nKd 0.09 0.09 0.1",
    "newmtl cap\nKd 0.75 0.18 0.16",
  ].join("\n\n") + "\n";
  const manifest = {
    camera: { position: { x: 0, y: yOff + 3.2, z: 14 }, direction: { x: 0, y: -0.05, z: -1 }, fov: 30 },
    aabb: { min: { x: -2, y: yOff, z: -0.7 }, max: { x: 2, y: yOff + 5.4, z: 0.7 } },
    obj: `obj_${name}`, mtl: `mtl_${name}`, textures: Object.keys(textures),
  };
  return { obj: o.text(), mtl, manifest, textures, tris: o.tris, yOff };
}

if (process.argv[1] && process.argv[1].endsWith("fixture.mjs")) {
  const f = makeAvatarFixture();
  console.log("tris", f.tris, "obj bytes", f.obj.length, "sample v line:", f.obj.split("\n").find((l) => l.startsWith("v ")));
}
