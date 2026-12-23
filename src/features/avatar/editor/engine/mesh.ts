// Reads Roblox's mesh files, versions 1.00 to 7.00 ("Roblox FileMesh format", devforum.roblox.com/t/326114). The format is Roblox's own and may
// change, so an unknown version is an error of that one mesh.
import { CAP } from "./caps";
import { Bytes } from "./rbxm";

export type MeshBone = { name: string; up: number; /** in the mesh's space, like a CFrame: x y z and the turn */ at: number[] };
/** One face movement: how far each face bone goes (x y z) and turns (degrees), 6 numbers per bone. `of`: the controls whose strengths are multiplied. */
export type Facs = { bones: string[]; controls: string[]; poses: { of: number[]; by: Float32Array }[] };
/** `n` corners in `idx` threes. `joint` and `weight`: four per corner, numbers of `bones`, weights 0 to 255. */
export type Mesh = { pos: Float32Array; nor: Float32Array; uv: Float32Array; tan: Int8Array | null; col: Uint8Array | null; idx: Uint32Array; bones: MeshBone[]; joint: Uint16Array | null; weight: Uint8Array | null; facs: Facs | null };
/** Unpacks a Draco stream. Given by the worker, which loads the decoder with the first packed mesh. */
export type Unpack = (b: Uint8Array) => Pick<Mesh, "pos" | "nor" | "uv" | "tan" | "col" | "idx">;
const bad = (what: string) => new Error(`Broken mesh: ${what}`), text = new TextDecoder();
export const version = (b: Uint8Array): string => /^version (\d+\.\d+)/.exec(text.decode(b.subarray(0, 14)))?.[1] ?? "";
/** Needs `unpack`. */
export const isPacked = (b: Uint8Array): boolean => Number(version(b)) >= 7;

function old(b: Uint8Array, scale: number): Mesh {
  const s = text.decode(b), from = s.indexOf("["), count = 3 * Number(s.slice(0, from).trim().split(/\s+/).at(-1)); if (from < 0 || !(count > 0)) throw bad("no corners"); if (count > 3 * CAP.triangles) throw bad("too many triangles"); // the file says how many it has
  const n = new Float64Array(count * 9 + 9), next = /-?\d[\d.eE+-]*|-?\.\d[\d.eE+-]*|nan|-?inf/gi; let have = 0; next.lastIndex = from;
  for (let x; have < n.length && (x = next.exec(s)); have++) { const v = Number(x[0]); if (Number.isFinite(v)) n[have] = v; } if (Math.floor(have / 9) !== count) throw bad("cut off");
  // the same corner is written again for every triangle that uses it
  const seen = new Map<string, number>(), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx = new Uint32Array(count);
  for (let i = 0; i < idx.length; i++) {
    const v = n.subarray(i * 9, i * 9 + 8), key = v.join(); let at = seen.get(key); if (seen.size > CAP.corners) throw bad("too many corners");
    if (at === undefined) { seen.set(key, at = seen.size); pos.push(v[0]! * scale, v[1]! * scale, v[2]! * scale); nor.push(v[3]!, v[4]!, v[5]!); uv.push(v[6]!, 1 - v[7]!); }
    idx[i] = at;
  }
  return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), tan: null, col: null, idx, bones: [], joint: null, weight: null, facs: null };
}

function corners(r: Bytes, n: number, size: number) {
  if (size !== 36 && size !== 40) throw bad("corner size"); if (n * size > r.left || n > CAP.corners) throw bad("cut off or too much");
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), tan = new Int8Array(n * 4), col = size === 40 ? new Uint8Array(n * 4) : null, { v, b } = r;
  let real = false, tinted = false;
  for (let i = 0, o = r.o; i < n; i++, o += size) {
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = v.getFloat32(o + 4 * k, true); nor[i * 3 + k] = v.getFloat32(o + 12 + 4 * k, true); }
    uv[i * 2] = v.getFloat32(o + 24, true); uv[i * 2 + 1] = v.getFloat32(o + 28, true);
    for (let k = 0; k < 4; k++) { const t = b[o + 32 + k]!; tan[i * 4 + k] = t - 127; if (t) real = true; if (col && (col[i * 4 + k] = b[o + 36 + k]!) !== 255) tinted = true; }
  }
  r.take(n * size);
  return { pos, nor, uv, tan: real ? tan : null, col: tinted ? col : null };
}
function faces(r: Bytes, n: number) { if (n > CAP.triangles) throw bad("too many triangles"); const b = r.take(n * 12); return new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
/** Only the finest level of detail. */
const finest = (idx: Uint32Array, lods: number[]) => lods.length > 1 && lods[1]! > lods[0]! && lods[1]! * 3 <= idx.length ? idx.slice(lods[0]! * 3, lods[1]! * 3) : idx;
type Skin = { b: Uint8Array | null; bones: Uint8Array; names: Uint8Array; parts: Uint8Array };
function skin(m: Mesh, s: Skin): void {
  const n = m.pos.length / 3, r = new Bytes(s.bones), subs = new Bytes(s.parts); if (r.left > CAP.bones * 60 || subs.left > CAP.subsets * 72) throw bad("too many bones");
  const name = (at: number) => { let e = at; while (s.names[e] && e < at + 100) e++; return text.decode(s.names.subarray(at, e)); };
  while (r.left >= 60) { const at = r.u32(), up = r.u16(); r.u16(); r.f32(); const turn = r.floats(9), p = r.floats(3); m.bones.push({ name: name(at), up: up === 0xffff ? -1 : up, at: [...p, ...turn] }); }
  if (!s.b || !m.bones.length) return;
  m.joint = new Uint16Array(n * 4); m.weight = new Uint8Array(n * 4);
  while (subs.left >= 72) {
    subs.u32(); subs.u32(); const from = subs.u32(), len = subs.u32(); subs.u32(); const map = Array.from({ length: 26 }, () => subs.u16());
    for (let i = from * 4; i < Math.min(from + len, n) * 4; i++) { const w = s.b[(i >> 2) * 8 + 4 + (i & 3)]!, bone = map[s.b[(i >> 2) * 8 + (i & 3)]!] ?? 0xffff; if (w && bone < m.bones.length) { m.joint[i] = bone; m.weight[i] = w; } }
  }
}
const names = (b: Uint8Array) => text.decode(b).split("\0").filter(Boolean);
function facs(b: Uint8Array): Facs | null {
  if (b.length < 24) return null;
  const r = new Bytes(b), nb = r.u32(), nc = r.u32(), nq = r.u64(), n2 = r.u32(), n3 = r.u32(), bones = names(r.take(nb)), controls = names(r.take(nc)), q = new Bytes(r.take(nq));
  const two = r.take(n2), three = r.take(n3), groups = [...controls.map((_, i) => [i]), ...triples(two, 2), ...triples(three, 3)]; if (groups.length * bones.length > CAP.face) throw bad("face data"); const poses = groups.map((of) => ({ of, by: new Float32Array(bones.length * 6) }));
  for (let k = 0; k < 6; k++) {
    const kind = q.u16(), rows = q.u32(), cols = q.u32(); if (Math.max(rows, 1) * Math.max(cols, 1) > CAP.face) throw bad("face data");
    const lo = kind === 2 ? q.f32() : 0, step = kind === 2 ? (q.f32() - lo) / 65535 : 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const v = kind === 2 ? lo + q.u16() * step : q.f32(), by = poses[j]?.by; if (by && i < bones.length && Math.abs(v) <= 1000) by[i * 6 + k] = v; }
  }
  return { bones, controls, poses };
}
function triples(b: Uint8Array, k: number): number[][] { const r = new Bytes(b), out: number[][] = []; while (r.left >= 2 * k) out.push(Array.from({ length: k }, () => r.u16())); return out; }

export function readMesh(b: Uint8Array, unpack?: Unpack): Mesh {
  if (b.length > CAP.bytes) throw bad("too big");
  const ver = version(b), v = Number(ver), none = { bones: [], joint: null, weight: null, facs: null };
  if (ver === "1.00" || ver === "1.01") return checked(old(b, ver === "1.00" ? 0.5 : 1));
  const r = new Bytes(b); while (r.u8() !== 10) { if (r.o > 40) throw bad("header"); }
  if (v >= 2 && v < 4) {
    const from = r.o, head = r.u16(), size = r.u8(); r.u8(); let lods = 0; if (v >= 3) { r.u16(); lods = r.u16(); }
    const nv = r.u32(), nf = r.u32(); r.o = from + head;
    const m = { ...corners(r, nv, size), idx: faces(r, nf), ...none };
    return checked({ ...m, idx: finest(m.idx, Array.from({ length: lods }, () => r.u32())) });
  }
  if (v >= 4 && v < 6) {
    const from = r.o, head = r.u16(); r.u16(); const nv = r.u32(), nf = r.u32(), nl = r.u16(), nb = r.u16(), nn = r.u32(), ns = r.u16(); r.u16(); if (v >= 5) r.u32(); const fs = v >= 5 ? r.u32() : 0; r.o = from + head;
    const c = corners(r, nv, 40), sk = nb ? r.take(nv * 8) : null, idx = faces(r, nf), lods = Array.from({ length: nl }, () => r.u32()), m: Mesh = { ...c, idx: finest(idx, lods), ...none, bones: [] };
    skin(m, { b: sk, bones: r.take(nb * 60), names: r.take(nn), parts: r.take(ns * 72) });
    if (fs) m.facs = facs(r.take(fs));
    return checked(m);
  }
  if (v >= 6 && v < 8) {
    let m: Mesh | null = null, lods: number[] = [], sk: Skin | null = null, face: Uint8Array | null = null;
    while (r.left >= 16) {
      const name = String.fromCharCode(...r.take(8)).replace(/[\0 ]+$/, ""), kind = r.u32(), c = new Bytes(r.take(r.u32()));
      if (name === "COREMESH") { if (kind === 1) { const k = corners(c, c.u32(), 40); m = { ...k, idx: faces(c, c.u32()), ...none, bones: [] }; } else if (kind === 2 && unpack) m = { ...unpack(c.raw()), ...none, bones: [] }; else throw bad(`core ${kind}`); }
      else if (name === "LODS") { c.u16(); c.u8(); lods = Array.from({ length: Math.min(c.u32(), 64) }, () => c.u32()); }
      else if (name === "SKINNING") { const n = c.u32(), w = c.take(n * 8), bones = c.take(c.u32() * 60), table = c.raw(); sk = { b: w, bones, names: table, parts: c.take(c.u32() * 72) }; }
      else if (name === "FACS") face = c.raw();
    }
    if (!m) throw bad("no surface");
    m.idx = finest(m.idx, lods); if (sk) skin(m, sk); if (face) m.facs = facs(face);
    return checked(m);
  }
  throw new Error(`Unknown mesh version ${ver || "?"}`);
}
/** Every triangle uses corners that exist, and no place is endless. */
function checked(m: Mesh): Mesh {
  const n = m.pos.length / 3; if (!n || !m.idx.length) throw bad("empty");
  for (let i = 0; i < m.idx.length; i++) if (m.idx[i]! >= n) throw bad("triangle");
  for (let i = 0; i < m.pos.length; i++) if (!Number.isFinite(m.pos[i]!)) m.pos[i] = 0;
  return m;
}
