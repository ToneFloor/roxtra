// Reads Roblox model files (.rbxm and .rbxmx) for the Explorer window and the Texture, Mesh and Content buttons. Read-only: it builds a tree of
// class, name and a few text properties, and never runs, changes or sends anything. The file comes from whoever made the item, so nothing in it is
// trusted: every read is checked, sizes are capped before memory is taken, nothing walks the tree by calling itself, and the work is
// done in steps, so the page keeps moving however bad the file is. The idea of an explorer is from BTRoblox; the code is Roxtra's own.
//
// .rbxm: "<roblox!", 6 signature bytes, u16 version, i32 classes, i32 instances, 8 spare; then chunks of [name x4, u32 packed size, u32 size, u32 spare, data].
// Data is plain (packed size 0) or one LZ4 block. Newer files may use Zstandard: those are reported, not read.

export type RNode = { ref: number; className: string; name: string; props: [string, string][]; children: RNode[] };
export type RModel = { format: "binary" | "xml"; roots: RNode[]; count: number };
export type RbxmCode = "empty" | "format" | "zstd" | "corrupt" | "too-big";
export class RbxmError extends Error {
  constructor(readonly code: RbxmCode, msg: string) { super(msg); }
}
const corrupt = (msg: string) => new RbxmError("corrupt", msg), tooBig = (msg: string) => new RbxmError("too-big", msg);

/** chunk: one unpacked chunk. total: all of them together. props: per instance. ms: working time, all steps together. */
export const LIMITS = { bytes: 16 * 1024 * 1024, chunk: 32 * 1024 * 1024, total: 96 * 1024 * 1024, instances: 20000, props: 200, propLen: 2000, nameLen: 200, ms: 4000 };
/** LZ4 can't make data more than 255 times larger: a file that says so lies. */
export const lz4MaxOut = (n: number): number => n * 255 + 64;
const MAGIC = [0x3c, 0x72, 0x6f, 0x62, 0x6c, 0x6f, 0x78, 0x21], SIGNATURE = [0x89, 0xff, 0x0d, 0x0a, 0x1a, 0x0a], ZSTD = [0x28, 0xb5, 0x2f, 0xfd];
/** Besides Name: links to other assets, worth showing. */
const KEEP = /(Id|Template|Texture|Content|Url|Image|Graphic)$/i;
const startsWith = (b: Uint8Array, sig: readonly number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** Work in steps: every `yield` is a moment to let the page draw. */
type Steps<T> = Generator<void, T, void>;
function finish<T>(steps: Steps<T>): T { for (;;) { const s = steps.next(); if (s.done) return s.value; } }

/** One LZ4 block. Refuses any read, copy or look back outside the data. */
export const lz4Block = (src: Uint8Array, size: number): Uint8Array => finish(unpack(src, size));
function* unpack(src: Uint8Array, size: number): Steps<Uint8Array> {
  if (!Number.isSafeInteger(size) || size < 0 || size > LIMITS.chunk) throw tooBig("chunk too large");
  if (size > lz4MaxOut(src.length)) throw corrupt("declared length does not fit the data");
  const out = new Uint8Array(size), end = src.length;
  let i = 0, o = 0;
  const bad = () => corrupt("bad LZ4 data");
  const length = (n: number) => { if (n === 15) for (let b = 255; b === 255; n += b) { if (i >= end) throw bad(); b = src[i++]!; } return n; };
  for (let parts = 1; i < end; parts++) {
    if (parts % 16384 === 0) yield;
    const token = src[i++]!, plain = length(token >>> 4);
    if (i + plain > end || o + plain > size) throw bad();
    out.set(src.subarray(i, i + plain), o); i += plain; o += plain;
    if (i >= end) break; // the last part has no copy
    if (i + 2 > end) throw bad();
    const back = src[i]! | (src[i + 1]! << 8); i += 2;
    if (!back || back > o) throw bad();
    const n = length(token & 15) + 4;
    if (o + n > size) throw bad();
    // a copy may overlap itself ("abc" repeated): each round copies everything written so far, so it doubles
    for (let left = n; left > 0; ) { const part = Math.min(left, back + n - left); out.copyWithin(o, o - back - (n - left), o - back - (n - left) + part); o += part; left -= part; }
  }
  if (o !== size) throw bad();
  return out;
}

const decoder = () => new TextDecoder();
class Reader {
  o = 0;
  constructor(readonly b: Uint8Array, readonly text: TextDecoder) {}
  take(n: number): number { const o = this.o; if (n < 0 || o + n > this.b.length) throw corrupt("unexpected end of data"); this.o = o + n; return o; }
  u8() { return this.b[this.take(1)]!; }
  u32() { const o = this.take(4), b = this.b; return (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0; }
  bytes(n: number) { const o = this.take(n); return this.b.subarray(o, o + n); }
  /** A text, cut after `max` bytes. */
  str(max: number): string { const n = this.u32(), o = this.take(n); return n ? this.text.decode(this.b.subarray(o, o + Math.min(n, max))) : ""; }
  /** Ids: four byte columns, zigzag, each the difference to the one before. */
  refs(n: number): number[] {
    if (n > LIMITS.instances) throw tooBig("too many instances");
    const raw = this.bytes(n * 4), out: number[] = [];
    for (let i = 0, sum = 0; i < n; i++) {
      const v = ((raw[i]! << 24) | (raw[n + i]! << 16) | (raw[2 * n + i]! << 8) | raw[3 * n + i]!) >>> 0;
      out.push(sum = (sum + ((v >>> 1) ^ -(v & 1))) | 0);
    }
    return out;
  }
}

type Nodes = Map<number, RNode>;
const addNode = (nodes: Nodes, ref: number, className: string): RNode => {
  if (nodes.size >= LIMITS.instances) throw tooBig("too many instances");
  const node: RNode = { ref, className, name: className, props: [], children: [] };
  nodes.set(ref, node);
  return node;
};
function setProp(node: RNode, prop: string, value: string): void {
  if (prop === "Name") node.name = value.slice(0, LIMITS.nameLen) || node.className;
  else if (value && value.length <= LIMITS.propLen && node.props.length < LIMITS.props && KEEP.test(prop)) node.props.push([prop, value]);
}

function* parseBinary(b: Uint8Array): Steps<RModel> {
  if (!startsWith(b, SIGNATURE, 8)) throw new RbxmError("format", "not a Roblox model file");
  const text = decoder(), r = new Reader(b, text), nodes: Nodes = new Map(), parentOf = new Map<number, number>();
  const classes = new Map<number, number[]>(); // class number -> its instances, in the order of the values
  r.o = 20;
  if (r.u32() > LIMITS.instances) throw tooBig("too many instances");
  r.o = 32;
  for (let unpacked = 0; ; ) {
    yield;
    const name = String.fromCharCode(...r.bytes(4)).replace(/\0+$/, ""), packed = r.u32(), size = r.u32();
    r.u32();
    // both sizes are checked before any memory is taken
    const stored = packed || size;
    if (stored > b.length - r.o) throw corrupt("chunk longer than the file");
    if (packed && size > lz4MaxOut(packed)) throw corrupt("declared length does not fit the data");
    if (name === "END") break;
    const raw = r.bytes(stored);
    if (name === "INST" || name === "PROP" || name === "PRNT") { // the others are never unpacked
      if (packed && startsWith(raw, ZSTD)) throw new RbxmError("zstd", "this file uses Zstandard compression");
      if (packed && size > LIMITS.chunk) throw tooBig("chunk too large");
      if (packed && (unpacked += size) > LIMITS.total) throw tooBig("model too large when unpacked");
      const c = new Reader(packed ? yield* unpack(raw, size) : raw, text);
      if (name === "PRNT") {
        c.u8();
        const n = c.u32(), kids = c.refs(n), parents = c.refs(n);
        kids.forEach((k, i) => parentOf.set(k, parents[i]!));
      } else if (name === "INST") {
        const id = c.u32(), className = c.str(LIMITS.nameLen);
        c.u8();
        const refs = c.refs(c.u32());
        classes.set(id, refs);
        for (const ref of refs) addNode(nodes, ref, className);
      } else {
        const refs = classes.get(c.u32()), prop = c.str(LIMITS.nameLen);
        if (refs && c.u8() === 1 && (prop === "Name" || KEEP.test(prop))) for (const [i, ref] of refs.entries()) { // 1: text
          if (i % 1024 === 1023) yield;
          const v = c.str(LIMITS.propLen + 1), node = nodes.get(ref);
          if (node) setProp(node, prop, v);
        }
      }
    }
    if (r.o >= b.length) throw corrupt("missing END chunk");
  }
  return link(nodes, parentOf, "binary");
}

function link(nodes: Nodes, parentOf: ReadonlyMap<number, number>, format: RModel["format"]): RModel {
  const up = (n: RNode) => { const p = parentOf.get(n.ref); return p === undefined ? undefined : nodes.get(p); };
  // parents in a circle would make an endless tree: the circle is cut where it is found. Every node is looked at once.
  const walk = new Map<RNode, number>(), cut = new Set<RNode>();
  let round = 0;
  for (const node of nodes.values()) {
    round++;
    for (let n: RNode | undefined = node; n; n = up(n)) {
      const seen = walk.get(n);
      if (seen === round) cut.add(n);
      if (seen) break;
      walk.set(n, round);
    }
  }
  const roots: RNode[] = [];
  for (const node of nodes.values()) (cut.has(node) ? roots : up(node)?.children ?? roots).push(node);
  return { format, roots, count: nodes.size };
}

const ENTITY: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const xmlText = (s: string): string => (s.includes("&") ? s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{1,8});/gi, (all, e: string) => {
  if (e[0] !== "#") return ENTITY[e.toLowerCase()] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
}) : s);
const attr = (attrs: string, key: "class" | "name") => (key === "class" ? /\bclass\s*=\s*"([^"]*)"/ : /\bname\s*=\s*"([^"]*)"/).exec(attrs)?.[1];

function* parseXml(text: string): Steps<RModel> {
  if (!/^\s*<roblox[\s>]/.test(text)) throw new RbxmError("format", "not a Roblox model file");
  const nodes: Nodes = new Map(), parentOf = new Map<number, number>(), open: RNode[] = [], tagName = /[A-Za-z_][\w:.-]*/y;
  let prop: { tag: string; name: string; text: string; depth: number } | null = null, depth = 0;
  /** From `from` to the next `end`. Without one the file is cut off: stop at once, and never search the rest again. */
  const until = (end: string, from: number) => { const at = text.indexOf(end, from); if (at < 0) throw corrupt("unexpected end of data"); return at; };
  const full = () => !prop || prop.text.length > LIMITS.propLen;
  const say = (s: string) => { if (!full()) prop!.text += s.slice(0, LIMITS.propLen + 1); };
  const most = (LIMITS.propLen + 1) * 10; // "&#1114111;" is one sign: more than this is too long, whatever it says
  for (let i = 0, tokens = 0, rested = 0; i < text.length; ) {
    if (++tokens % 4096 === 0 || i - rested > 65536) { rested = i; yield; }
    const lt = text.indexOf("<", i);
    if (!full()) say(xmlText(text.slice(i, Math.min(lt < 0 ? text.length : lt, i + most))));
    if (lt < 0) break;
    if (text.startsWith("<![CDATA[", lt)) { const e = until("]]>", lt + 9); say(text.slice(lt + 9, e)); i = e + 3; continue; }
    if (text.startsWith("<!--", lt)) { i = until("-->", lt + 4) + 3; continue; }
    if (text[lt + 1] === "?") { i = until("?>", lt + 2) + 2; continue; }
    const closing = text[lt + 1] === "/";
    tagName.lastIndex = lt + (closing ? 2 : 1);
    const tag = tagName.exec(text)?.[0];
    if (!tag) { say("<"); i = lt + 1; continue; }
    const gt = until(">", tagName.lastIndex), single = text[gt - 1] === "/", attrs = text.slice(tagName.lastIndex, Math.min(gt, tagName.lastIndex + 2000));
    i = gt + 1;
    if (closing) {
      depth--;
      if (tag === "Item") open.pop();
      else if (prop && tag === prop.tag && depth === prop.depth) { const node = open.at(-1); if (node) setProp(node, prop.name, prop.text.trim()); prop = null; }
      continue;
    }
    if (tag === "Item") {
      const node = addNode(nodes, nodes.size, attr(attrs, "class")?.slice(0, LIMITS.nameLen) ?? "Instance"), parent = open.at(-1);
      if (parent) parentOf.set(node.ref, parent.ref);
      if (!single) open.push(node);
    } else if (!prop && open.length && !single) {
      const name = attr(attrs, "name");
      if (name !== undefined) prop = { tag, name, text: "", depth };
    }
    if (!single) depth++;
  }
  return link(nodes, parentOf, "xml");
}

export function* parse(bytes: Uint8Array): Steps<RModel> {
  if (!bytes.length) throw new RbxmError("empty", "the file is empty");
  if (bytes.length > LIMITS.bytes) throw tooBig("the file is too large to show");
  return yield* startsWith(bytes, MAGIC) ? parseBinary(bytes) : parseXml(decoder().decode(bytes));
}
/** All at once, for tests and small files. Throws RbxmError. */
export const parseModel = (bytes: Uint8Array): RModel => finish(parse(bytes));
/** In slices of about 8 ms, with `rest` between them. Rejects with RbxmError, or when `signal` stops it. */
export async function readModel(bytes: Uint8Array, signal: AbortSignal, rest = () => new Promise<void>((r) => setTimeout(r))): Promise<RModel> {
  const steps = parse(bytes);
  for (let worked = 0; ; await rest()) {
    signal.throwIfAborted();
    const start = performance.now();
    do { const s = steps.next(); if (s.done) return s.value; } while (performance.now() - start < 8);
    if ((worked += performance.now() - start) > LIMITS.ms) throw tooBig("the file takes too long to read");
  }
}

/** Asset ids in a value: rbxassetid://N, ...?id=N, /asset/N. */
export function assetIdsIn(value: string): number[] {
  const ids = [...value.matchAll(/(?:rbxassetid:\/\/|[?&]id=|\/asset\/)(\d{1,20})/gi)].map((m) => Number(m[1]));
  return [...new Set(ids.filter((n) => Number.isSafeInteger(n) && n > 0))];
}
/** Every link to another asset, in the order of the tree. `path` holds the last 12 names at most. */
export function contentRefs(model: RModel, max = 200): { path: string; prop: string; id: number }[] {
  const out: { path: string; prop: string; id: number }[] = [], have = new Set<string>();
  type Step = { node: RNode; up: Step | null };
  const path = (s: Step) => { const names: string[] = []; for (let x: Step | null = s; x; x = x.up) { if (names.length === 12) { names.push("…"); break; } names.push(x.node.name); } return names.reverse().join("."); };
  const todo: Step[] = model.roots.map((node) => ({ node, up: null })).reverse();
  for (let s: Step | undefined; out.length < max && (s = todo.pop()); ) {
    for (const [prop, v] of s.node.props) for (const id of assetIdsIn(v)) {
      const key = `${prop} ${id}`;
      if (out.length < max && !have.has(key)) { have.add(key); out.push({ path: path(s), prop, id }); }
    }
    for (let i = s.node.children.length; i--; ) todo.push({ node: s.node.children[i]!, up: s });
  }
  return out;
}
