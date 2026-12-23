// Reads a whole Roblox model file (.rbxm and .rbxmx) with the values the figure needs: numbers, places, colours, curves, links between objects.
// Format: rbx-dom's docs/binary.md, docs/attributes.md and docs/xml.md. The file comes from whoever made the item: every read is checked, sizes are
// capped before memory is taken, scripts are data like everything else.
import { CAP } from "./caps";
import { zstd } from "./zstd";

/** A place: x y z, then the 3x3 turn row by row, in the order of Roblox's CFrame:GetComponents(). */
export type CF = number[];
export type Value = string | number | boolean | number[] | Uint8Array | Inst | null;
export type Inst = { cls: string; name: string; props: Map<string, Value>; kids: Inst[]; up: Inst | null };

const bad = (what: string) => new Error(`Broken model file: ${what}`);

/** Older names of the same thing. */
const SAME: Record<string, string> = { size: "Size", Color3uint8: "Color", shape: "Shape", TextureContent: "TextureId", TextureID: "TextureId", MeshContent: "MeshId", CageMeshContent: "CageMeshId", ReferenceMeshContent: "ReferenceMeshId", ColorMapContent: "ColorMap", NormalMapContent: "NormalMap", MetalnessMapContent: "MetalnessMap",
  RoughnessMapContent: "RoughnessMap", EmissiveMaskContent: "EmissiveMask", FaceControlsContent: "FaceControls", ImageContent: "Image", AudioContent: "SoundId" };
/** Texts that are really bytes. */
const BYTES = /^(?:AttributesSerialize|ValuesAndTimes|Tags|.*Serialize[d]?|HSRData.*|FACSDataLite|WrapDeformer.*|PhysicsData|.*Mesh[Dd]ata.*|.*Grid.*)$/;
/** What every object brings and nobody here asks for. A movement has up to 30,000 objects. */
const IDLE = /^(?:Tags|SourceAssetId|DefinesCapabilities|Capabilities|HistoryId|UniqueId)$/, NONE = new Uint8Array();
const put = (i: Inst, name: string, v: Value, key = SAME[name] ?? name) => {
  if (name === "Name") { if (typeof v === "string") i.name = v; return; }
  if (v === NONE || v === "" && typeof i.props.get(key) === "string") return; // the new name is there but empty: the old one has it
  i.props.set(key, v);
};
const make = (cls: string): Inst => ({ cls, name: cls, props: new Map(), kids: [], up: null });
const hang = (kid: Inst, up: Inst | null, roots: Inst[]) => { kid.up = up; (up ? up.kids : roots).push(kid); };
/** Every object that hangs somewhere can be reached from the top, in a few steps. One inside itself can't. */
function whole(roots: Inst[], hung: number): Inst[] {
  let n = 0, deep = 0; for (let l = roots; l.length; l = l.flatMap((i) => i.kids)) { n += l.length; if (++deep > CAP.depth) throw bad("too deep"); }
  if (n !== hung) throw bad("an object inside itself"); return roots;
}

/** One LZ4 block (https://github.com/lz4/lz4/blob/dev/doc/lz4_Block_format.md). */
function lz4(src: Uint8Array, size: number): Uint8Array {
  if (size > CAP.bytes || size > src.length * 255 + 64) throw bad("size");
  const out = new Uint8Array(size), end = src.length;
  let i = 0, o = 0;
  const more = (n: number) => { if (n === 15) for (let b = 255; b === 255; n += b) { if (i >= end) throw bad("LZ4"); b = src[i++]!; } return n; };
  while (i < end) {
    const token = src[i++]!, plain = more(token >> 4);
    if (i + plain > end || o + plain > size) throw bad("LZ4");
    out.set(src.subarray(i, i + plain), o); i += plain; o += plain;
    if (i >= end) break;
    const back = src[i]! | src[i + 1]! << 8; i += 2;
    const n = more(token & 15) + 4;
    if (!back || back > o || o + n > size) throw bad("LZ4");
    if (back >= n) { out.copyWithin(o, o - back, o - back + n); o += n; } else for (let k = 0; k < n; k++, o++) out[o] = out[o - back]!;
  }
  if (o !== size) throw bad("LZ4");
  return out;
}

const text = new TextDecoder(), f32 = new DataView(new ArrayBuffer(4));
/** Roblox keeps a float's sign in its last bit. */
const turned = (u: number) => { f32.setUint32(0, (u >>> 1 | u << 31) >>> 0); return f32.getFloat32(0); };
const zig = (u: number) => (u >>> 1) ^ -(u & 1);
/** The 24 turns that have a number of their own: Y, then X, then Z, in quarter turns. */
const TURNS: Record<number, [number, number, number]> = { 2: [0, 0, 0], 3: [1, 0, 0], 5: [0, 2, 2], 6: [-1, 0, 0], 7: [0, 2, 1], 9: [0, 1, 1], 10: [0, 0, 1], 12: [0, -1, 1], 13: [-1, -1, 0], 14: [0, -1, 0], 16: [1, -1, 0], 17: [0, 1, 2],
  20: [0, 2, 0], 21: [-1, 2, 0], 23: [0, 0, 2], 24: [1, 2, 0], 25: [0, 0, -1], 27: [0, -1, -1], 28: [0, 2, -1], 30: [0, 1, -1], 31: [1, 1, 0], 32: [0, 1, 0], 34: [-1, 1, 0], 35: [0, -1, 2] };
const QUARTERS = new Map<number, number[]>();
function quarter(id: number): number[] {
  const have = QUARTERS.get(id); if (have) return have; const t = TURNS[id]; if (!t) throw bad("turn");
  const c = (n: number) => [1, 0, -1, 0][n & 3]!, s = (n: number) => [0, 1, 0, -1][n & 3]!, [x, y, z] = t, cx = c(x), sx = s(x), cy = c(y), sy = s(y), cz = c(z), sz = s(z);
  const all = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx]; QUARTERS.set(id, all); return all;
}

export class Bytes {
  o = 0; readonly v: DataView;
  constructor(readonly b: Uint8Array) { this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  private at(n: number) { const o = this.o; if (!(n >= 0) || o + n > this.b.length) throw bad("cut off"); this.o = o + n; return o; }
  get left() { return this.b.length - this.o; }
  u8() { return this.b[this.at(1)]!; }
  i8() { return this.v.getInt8(this.at(1)); }
  u16() { return this.v.getUint16(this.at(2), true); }
  u32() { return this.v.getUint32(this.at(4), true); }
  i32() { return this.v.getInt32(this.at(4), true); }
  f32() { return this.v.getFloat32(this.at(4), true); }
  f64() { return this.v.getFloat64(this.at(8), true); }
  u64() { return this.u32() + this.u32() * 2 ** 32; }
  take(n: number) { const o = this.at(n); return this.b.subarray(o, o + n); }
  raw() { const n = this.u32(); return n ? this.take(n) : NONE; }
  str() { return text.decode(this.raw()); }
  floats(n: number) { if (n * 4 > this.left) throw bad("cut off"); const o = this.at(n * 4), out: number[] = []; for (let i = 0; i < n; i++) out.push(this.v.getFloat32(o + i * 4, true)); return out; }
  // columns: all first bytes, then all second ones ...
  columns(n: number): Uint32Array { const b = this.take(n * 4), out = new Uint32Array(n); for (let i = 0; i < n; i++) out[i] = b[i]! << 24 | b[n + i]! << 16 | b[2 * n + i]! << 8 | b[3 * n + i]!; return out; }
  ints(n: number) { return Array.from(this.columns(n), zig); }
  reals(n: number) { return Array.from(this.columns(n), turned); }
  /** `k` numbers each, stored one component after the other. */
  many(n: number, k: number): number[][] { const c = Array.from({ length: k }, () => this.reals(n)); return Array.from({ length: n }, (_, i) => c.map((x) => x[i]!)); }
  refs(n: number) { let sum = 0; return this.ints(n).map((v) => sum = sum + v | 0); }
  cframes(n: number): CF[] {
    const turn = Array.from({ length: n }, () => { const id = this.u8(); return id ? quarter(id) : this.floats(9); }), x = this.columns(n), y = this.columns(n), z = this.columns(n);
    return turn.map((t, i) => [turned(x[i]!), turned(y[i]!), turned(z[i]!), t[0]!, t[1]!, t[2]!, t[3]!, t[4]!, t[5]!, t[6]!, t[7]!, t[8]!]);
  }
}

/** The values of one property for every object of its class. Undefined: a kind we have no use for. */
function values(c: Bytes, kind: number, n: number, name: string, shared: Uint8Array[], of: (ref: number) => Inst | null): Value[] | undefined {
  const each = (f: () => Value) => Array.from({ length: n }, f);
  switch (kind) {
    case 0x01: return each(BYTES.test(name) ? () => c.raw() : () => c.str());
    case 0x02: return each(() => c.u8() !== 0);
    case 0x03: return c.ints(n);
    case 0x04: return c.reals(n);
    case 0x05: return each(() => c.f64());
    case 0x06: { const s = c.reals(n), o = c.ints(n); return s.map((x, i) => [x, o[i]!]); }
    case 0x0b: case 0x12: return Array.from(c.columns(n));
    case 0x0c: case 0x0e: return c.many(n, 3);
    case 0x0d: return c.many(n, 2);
    case 0x10: return c.cframes(n);
    case 0x13: return c.refs(n).map(of);
    case 0x15: return each(() => { const k = c.u32(); return c.floats(k * 3); });
    case 0x16: return each(() => { const k = c.u32(); return c.floats(k * 5); });
    case 0x17: return each(() => c.floats(2));
    case 0x18: return c.many(n, 4);
    case 0x1a: { const b = c.take(n * 3); return Array.from({ length: n }, (_, i) => [b[i]! / 255, b[n + i]! / 255, b[2 * n + i]! / 255]); }
    case 0x1b: { const hi = c.take(n * 8); return Array.from({ length: n }, (_, i) => { let v = 0n; for (let k = 0; k < 8; k++) v = v << 8n | BigInt(hi[k * n + i]!); return Number(v >> 1n ^ -(v & 1n)); }); }
    case 0x1c: return Array.from(c.columns(n), (i) => shared[i] ?? null);
    case 0x1e: { c.u8(); const v = c.cframes(n); c.u8(); return v.map((x) => c.u8() ? x : null); }
    case 0x22: { const src = c.ints(n), many = c.u32(); if (many * 4 > c.left) throw bad("cut off"); const uris = Array.from({ length: many }, () => c.str()); let k = 0; return src.map((s) => s === 1 ? uris[k++] ?? "" : ""); }
    default: return undefined;
  }
}

function binary(b: Uint8Array): Inst[] {
  const r = new Bytes(b), all = new Map<number, Inst>(), groups = new Map<number, Inst[]>(), shared: Uint8Array[] = [], roots: Inst[] = [], later: (() => void)[] = [], hung = new Set<Inst>();
  let total = 0, made = 0, set = 0;
  r.o = 32;
  for (;;) { // until the END chunk: a file without it was cut off
    const name = String.fromCharCode(...r.take(4)).replace(/\0/g, ""), packed = r.u32(), size = r.u32(); r.u32();
    if (name === "END") break;
    const raw = r.take(packed || size);
    if (!/^(?:SSTR|INST|PROP|PRNT)$/.test(name)) continue;
    if ((total += size) > CAP.bytes) throw bad("too big");
    const c = new Bytes(!packed ? raw : raw[0] === 0x28 && raw[1] === 0xb5 && raw[2] === 0x2f && raw[3] === 0xfd ? zstd(raw, size) : lz4(raw, size));
    if (name === "SSTR") { c.u32(); for (let n = c.u32(); n > 0; n--) { c.take(16); shared.push(c.raw()); } }
    else if (name === "INST") {
      const id = c.u32(), cls = c.str(); c.u8();
      const n = c.u32(); if ((made += n) > CAP.objects) throw bad("objects");
      groups.set(id, c.refs(n).map((ref) => { const i = make(cls); all.set(ref, i); return i; }));
    } else if (name === "PROP") later.push(() => { // links may point at objects of a later chunk
      const list = groups.get(c.u32()), prop = c.str(); if (!list || !c.left) return; if ((set += list.length) > CAP.values) throw bad("values"); if (IDLE.test(prop)) return;
      const key = SAME[prop]; values(c, c.u8(), list.length, prop, shared, (ref) => all.get(ref) ?? null)?.forEach((v, i) => put(list[i]!, prop, v, key));
    });
    else { c.u8(); const n = c.u32(), kids = c.refs(n), ups = c.refs(n); kids.forEach((k, i) => { const kid = all.get(k); if (!kid) return; if (hung.has(kid)) throw bad("an object in two places"); hung.add(kid); hang(kid, all.get(ups[i]!) ?? null, roots); }); }
  }
  for (const run of later) run();
  return whole(roots, hung.size);
}

// ── XML ──
const ENTITY: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(Number(d)) : ENTITY[n] ?? m);
const base64 = (s: string) => Uint8Array.from(atob(s.replace(/\s+/g, "")), (c) => c.charCodeAt(0));
const PLACE = ["X", "Y", "Z", "R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22"];
type Tag = { tag: string; name: string; own: Map<string, string>; text: string };
function xmlValue(t: Tag, prop: string, shared: Map<string, Uint8Array>): Value | undefined | { ref: string } {
  const s = t.text.trim(), n = (k: string) => Number(t.own.get(k) ?? 0), nums = () => s.split(/\s+/).filter(Boolean).map(Number);
  switch (t.tag) {
    case "string": case "ProtectedString": return BYTES.test(prop) ? base64(s) : t.text;
    case "BinaryString": return base64(s);
    case "SharedString": return shared.get(s) ?? null;
    case "bool": return s === "true";
    case "int": case "int64": case "float": case "double": case "token": case "BrickColor": return s === "INF" ? Infinity : s === "-INF" ? -Infinity : Number(s) || 0;
    case "Color3uint8": { const v = Number(s) >>> 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; }
    case "Color3": if (!t.own.size) { const v = Number(s) >>> 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; } return [n("R"), n("G"), n("B")];
    case "Vector3": return [n("X"), n("Y"), n("Z")];
    case "Vector2": return [n("X"), n("Y")];
    case "CoordinateFrame": case "OptionalCoordinateFrame": return PLACE.map(n);
    case "Content": case "ContentId": return (t.own.get("url") ?? t.own.get("uri") ?? "").trim();
    case "NumberSequence": case "ColorSequence": case "NumberRange": return nums();
    case "Ref": return { ref: s };
    default: return undefined;
  }
}
function xml(s: string): Inst[] {
  const roots: Inst[] = [], ids = new Map<string, Inst>(), links: [Inst, string, string][] = [], shared = new Map<string, Uint8Array>(), waiting: [Inst, string, Tag][] = [];
  const re = /<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)|<!--[\s\S]*?(?:-->|$)|<\?[\s\S]*?(?:\?>|$)|<(\/?)([\w.:-]+)(?![\w.:-])([^<>]*?)(\/?)>|([^<]+)/g;
  let at = null as Inst | null, prop: Tag | null = null, inner: string | null = null, props = false, count = 0;
  const attr = (a: string, k: string) => plain(new RegExp(`\\b${k}\\s*=\\s*"([^"]*)"`).exec(a)?.[1] ?? "");
  for (let m: RegExpExecArray | null; (m = re.exec(s));) {
    const [, cdata, close, tag, attrs = "", self, chars] = m, words = cdata ?? (chars === undefined ? undefined : plain(chars));
    if (words !== undefined) { if (prop) { if (inner) prop.own.set(inner, (prop.own.get(inner) ?? "") + words); else prop.text += words; } continue; }
    if (!tag) continue;
    if (tag === "Item") {
      if (close) { at = at?.up ?? null; continue; }
      if (++count > CAP.objects) throw bad("objects");
      const i = make(attr(attrs, "class")); hang(i, at, roots); ids.set(attr(attrs, "referent"), i); if (!self) at = i;
    } else if (tag === "Properties") props = !close && !self;
    else if (tag === "SharedString" && !props) { if (close) { if (prop) shared.set(prop.name, base64(prop.text)); prop = null; } else prop = { tag, name: attr(attrs, "md5"), own: new Map(), text: "" }; }
    else if (props && !prop) { if (close) continue; prop = { tag, name: attr(attrs, "name"), own: new Map(), text: "" }; if (self) { if (at) waiting.push([at, prop.name, prop]); prop = null; } }
    else if (prop) {
      if (close && tag === prop.tag && !inner) { if (at) waiting.push([at, prop.name, prop]); prop = null; } else if (close) inner = null; else if (!self && !(prop.tag === "OptionalCoordinateFrame" && tag === "CFrame")) { inner = tag; prop.own.set(tag, ""); }
    }
  }
  if (at) throw bad("cut off");
  for (const [i, name, t] of waiting) { const v = xmlValue(t, name, shared); if (v && typeof v === "object" && "ref" in v) links.push([i, name, v.ref]); else if (v !== undefined) put(i, name, v); }
  for (const [i, name, ref] of links) put(i, name, ids.get(ref) ?? null);
  return whole(roots, count);
}

/** The objects at the top of the file. */
export function readModel(b: Uint8Array): Inst[] {
  if (b.length > CAP.bytes) throw bad("too big");
  const head = text.decode(b.subarray(0, 40)).replace(/^\uFEFF?\s*/, "");
  if (head.startsWith("<roblox!")) return binary(b);
  if (/^<(?:roblox|\?xml)/.test(head)) return xml(text.decode(b));
  throw bad("not a model");
}

// ── asking ──
export const num = (i: Inst, k: string, or = 0): number => { const v = i.props.get(k); return typeof v === "number" ? v : or; };
export const str = (i: Inst, k: string): string => { const v = i.props.get(k); return typeof v === "string" ? v : ""; };
export const yes = (i: Inst, k: string, or = false): boolean => { const v = i.props.get(k); return typeof v === "boolean" ? v : or; };
export const list = (i: Inst, k: string, or: number[]): number[] => { const v = i.props.get(k); return Array.isArray(v) ? v : or; };
export const bytes = (i: Inst, k: string): Uint8Array | null => { const v = i.props.get(k); return v instanceof Uint8Array ? v : null; };
export const link = (i: Inst, k: string): Inst | null => { const v = i.props.get(k); return v && typeof v === "object" && "kids" in v ? v : null; };
export const kidOf = (i: Inst, ...cls: string[]): Inst | undefined => i.kids.find((k) => cls.includes(k.cls));
export function* within(roots: Iterable<Inst>): Generator<Inst> { const todo = [...roots].reverse(); for (let i; (i = todo.pop());) { yield i; for (let k = i.kids.length; k--;) todo.push(i.kids[k]!); } }

/** The number values, texts, vectors and places set on an object as attributes. Reading stops at a kind we don't know, because its length is unknown. */
function attributes(i: Inst): Map<string, Value> {
  const b = bytes(i, "AttributesSerialize"), out = new Map<string, Value>(); if (!b?.length) return out;
  const r = new Bytes(b);
  try {
    for (let n = r.u32(); n > 0; n--) {
      const name = r.str(), kind = r.u8();
      const v: Value | undefined = kind === 2 ? r.str() : kind === 3 ? r.u8() !== 0 : kind === 4 ? r.i32() : kind === 5 ? r.f32() : kind === 6 ? r.f64() : kind === 9 ? [r.f32(), r.i32()] : kind === 0x0a ? [r.f32(), r.i32(), r.f32(), r.i32()] : kind === 0x0e ? r.u32() : kind === 0x0f || kind === 0x11 ? r.floats(3)
        : kind === 0x10 ? r.floats(2) : kind === 0x14 ? (() => { const p = r.floats(3), id = r.u8(); return [...p, ...(id ? quarter(id) : r.floats(9))]; })() : kind === 0x17 ? r.floats(r.u32() * 3) : kind === 0x19 ? r.floats(r.u32() * 5) : kind === 0x1b ? r.floats(2) : kind === 0x1c ? r.floats(4) : undefined;
      if (v === undefined) break;
      out.set(name, v);
    }
  } catch { /* what came before it counts */ }
  return out;
}

/** A file of Roblox's installation: a plain way to it, so a stranger's file can't ask for anything else of ours. */
const OWN = /^[\w-]+(?:\/[\w-]+)*\.\w+$/;
/** The number in any of the ways a file names another file; a text for one inside Roblox's installation ("avatar/heads/head.mesh"). */
export function fileOf(uri: string): number | string | null {
  const s = uri.trim(), own = /^rbxasset:\/\/(.+)$/i.exec(s); if (own) { const name = own[1]!.replace(/\\/g, "/").toLowerCase(); return OWN.test(name) ? name : null; }
  const n = /^(?:rbxassetid:\/\/|rbxthumb:.*?\bid=)?(\d+)$/i.exec(s)?.[1] ?? /^rbxassetid:\/\/(\d+)/i.exec(s)?.[1] ?? /^https?:\/\/[^/]*roblox\.com\/.*?\bid=(\d+)/i.exec(s)?.[1] ?? /^https?:\/\/[^/]*roblox\.com\/(?:library|catalog|asset|item)\/(\d+)/i.exec(s)?.[1];
  return n && Number(n) > 0 && Number.isSafeInteger(Number(n)) ? Number(n) : null;
}
