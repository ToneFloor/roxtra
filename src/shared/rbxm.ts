// Read-only reader for Roblox model files (.rbxm binary and .rbxmx / legacy XML), written for ROXTRA from the public
// description of the format. Pure: no DOM, no chrome.*, so it runs in unit tests. It only builds a tree of
// { className, name, a few string properties } for the Explorer window and the Content button; it never executes,
// writes or uploads anything. Every read is bounds-checked and capped, so a broken or hostile file throws RbxmError
// instead of hanging the tab.
//
// Binary layout handled here: "<roblox!" + 6 signature bytes + u16 version + i32 class count + i32 instance count + 8
// reserved = 32-byte header, then chunks of [4-byte name, u32 compressed length, u32 length, u32 reserved, data].
// Data is raw (compressed length 0) or an LZ4 block. Zstandard chunks (newer files) are reported, not read.
// INST (class name + instance referents), PROP (only String-typed values: Name and content URLs) and PRNT (parent
// links) are read; everything else (META, SSTR, SIGN, other property types) is skipped.

export type RNode = { ref: number; className: string; name: string; props: [string, string][]; children: RNode[] };
export type RModel = { format: "binary" | "xml"; roots: RNode[]; count: number };
export class RbxmError extends Error {
  constructor(public code: "empty" | "format" | "zstd" | "corrupt" | "too-big", msg: string) { super(msg); }
}

// chunk = most one chunk may decompress to; total = most all decompressed chunks together may allocate (a file of many
// "small" chunks must not add up to gigabytes). LZ4 cannot grow data more than ~255x, so a declared length beyond that is a lie.
export const LIMITS = { bytes: 16 * 1024 * 1024, chunk: 32 * 1024 * 1024, total: 96 * 1024 * 1024, instances: 20000, propLen: 2000 };
const LZ4_MAX_RATIO = 255;
/** Largest output an LZ4 block of `n` bytes can honestly decode to (plus slack for the token/length bytes). */
export const lz4MaxOut = (n: number) => n * LZ4_MAX_RATIO + 64;
/** Chunks the reader looks inside; every other chunk is skipped without decompressing it. */
const READ_CHUNKS = new Set(["INST", "PROP", "PRNT"]);
const MAGIC = [0x3c, 0x72, 0x6f, 0x62, 0x6c, 0x6f, 0x78, 0x21]; // <roblox!
const SIG = [0x89, 0xff, 0x0d, 0x0a, 0x1a, 0x0a];
const ZSTD = [0x28, 0xb5, 0x2f, 0xfd];
const STRING_TYPE = 0x01;

/** Property names (besides Name) whose String value is kept: content references and short labels worth showing. */
const KEEP = /(Id|Template|Texture|Content|Url|Image|Graphic|SoundId|AnimationId|MeshId)$/i;

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** LZ4 block decompression (no frame header). Throws on any out-of-range read, copy or back-reference. */
export function lz4Block(src: Uint8Array, outLen: number): Uint8Array {
  if (!Number.isSafeInteger(outLen) || outLen < 0 || outLen > LIMITS.chunk) throw new RbxmError("too-big", "chunk too large");
  if (outLen > lz4MaxOut(src.length)) throw new RbxmError("corrupt", "declared length does not fit the data");
  const out = new Uint8Array(outLen);
  let i = 0, o = 0;
  const bad = () => new RbxmError("corrupt", "bad LZ4 data");
  while (i < src.length) {
    const token = src[i++];
    let lit = token >>> 4;
    if (lit === 15) { let b = 255; while (b === 255) { if (i >= src.length) throw bad(); b = src[i++]; lit += b; } }
    if (i + lit > src.length || o + lit > outLen) throw bad();
    out.set(src.subarray(i, i + lit), o); i += lit; o += lit;
    if (i >= src.length) break; // the last sequence has literals only
    if (i + 2 > src.length) throw bad();
    const off = src[i] | (src[i + 1] << 8); i += 2;
    if (off === 0 || off > o) throw bad();
    let len = token & 15;
    if (len === 15) { let b = 255; while (b === 255) { if (i >= src.length) throw bad(); b = src[i++]; len += b; } }
    len += 4;
    if (o + len > outLen) throw bad();
    for (let k = 0; k < len; k++, o++) out[o] = out[o - off]; // byte by byte: overlapping copies repeat the pattern
  }
  if (o !== outLen) throw bad();
  return out;
}

class Reader {
  o = 0;
  constructor(public b: Uint8Array) {}
  need(n: number) { if (n < 0 || this.o + n > this.b.length) throw new RbxmError("corrupt", "unexpected end of data"); }
  u8() { this.need(1); return this.b[this.o++]; }
  u32() { this.need(4); const b = this.b, o = this.o; this.o += 4; return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  i32() { return this.u32() | 0; }
  bytes(n: number) { this.need(n); const s = this.b.subarray(this.o, this.o + n); this.o += n; return s; }
  str(): string { const n = this.u32(); return utf8(this.bytes(n)); }
  /** n interleaved, zigzag-encoded, delta-accumulated referents (INST / PRNT). */
  refs(n: number): number[] {
    if (n > LIMITS.instances) throw new RbxmError("too-big", "too many instances");
    const raw = this.bytes(n * 4), out = new Array<number>(n);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const v = ((raw[i] << 24) | (raw[n + i] << 16) | (raw[2 * n + i] << 8) | raw[3 * n + i]) >>> 0;
      acc = (acc + ((v >>> 1) ^ -(v & 1))) | 0;
      out[i] = acc;
    }
    return out;
  }
}

const dec = new TextDecoder("utf-8", { fatal: false });
const utf8 = (b: Uint8Array) => dec.decode(b);

function keepProp(name: string, value: string): boolean {
  return !!value && value.length <= LIMITS.propLen && KEEP.test(name);
}

function parseBinary(b: Uint8Array): RModel {
  if (!startsWith(b, SIG, 8)) throw new RbxmError("format", "not a Roblox model file");
  const r = new Reader(b);
  r.o = 16;
  r.i32(); // class count (not needed)
  const total = r.i32();
  if (total < 0 || total > LIMITS.instances) throw new RbxmError("too-big", "too many instances");
  r.o = 32;
  const nodes = new Map<number, RNode>();
  const classes = new Map<number, number[]>(); // class id -> referents, in PROP value order
  const parentOf = new Map<number, number>();
  let unpacked = 0; // bytes allocated for decompressed chunks so far (LIMITS.total)
  for (;;) {
    const name = String.fromCharCode(...r.bytes(4)).replace(/\0+$/, "");
    const comp = r.u32(), len = r.u32();
    r.u32(); // reserved
    // both lengths are checked against the file before anything is allocated: raw data must be in the file, compressed
    // data must be in the file and cannot claim to decode to more than LZ4 allows
    const stored = comp === 0 ? len : comp;
    if (stored > b.length - r.o) throw new RbxmError("corrupt", "chunk longer than the file");
    if (comp !== 0 && len > lz4MaxOut(comp)) throw new RbxmError("corrupt", "declared length does not fit the data");
    if (name === "END") break;
    if (!READ_CHUNKS.has(name)) { r.bytes(stored); if (r.o >= b.length) throw new RbxmError("corrupt", "missing END chunk"); continue; } // META, SSTR, SIGN, ...: never decompressed
    let data: Uint8Array;
    if (comp === 0) data = r.bytes(len);
    else {
      const raw = r.bytes(comp);
      if (startsWith(raw, ZSTD)) throw new RbxmError("zstd", "this file uses Zstandard compression");
      if (len > LIMITS.chunk) throw new RbxmError("too-big", "chunk too large");
      if ((unpacked += len) > LIMITS.total) throw new RbxmError("too-big", "model too large when unpacked");
      data = lz4Block(raw, len);
    }
    const c = new Reader(data);
    if (name === "INST") {
      const id = c.i32(), className = c.str(); c.u8();
      const n = c.u32();
      const refs = c.refs(n);
      classes.set(id, refs);
      for (const ref of refs) {
        if (nodes.size >= LIMITS.instances) throw new RbxmError("too-big", "too many instances");
        nodes.set(ref, { ref, className, name: className, props: [], children: [] });
      }
    } else if (name === "PROP") {
      const id = c.i32(), prop = c.str(), type = c.u8();
      const refs = classes.get(id);
      if (!refs || type !== STRING_TYPE) continue; // only String values are read
      for (const ref of refs) {
        const v = c.str(), node = nodes.get(ref);
        if (!node) continue;
        if (prop === "Name") node.name = v || node.className;
        else if (keepProp(prop, v)) node.props.push([prop, v]);
      }
    } else if (name === "PRNT") {
      c.u8();
      const n = c.u32();
      const kids = c.refs(n), parents = c.refs(n);
      for (let i = 0; i < n; i++) parentOf.set(kids[i], parents[i]);
    }
    if (r.o >= b.length) throw new RbxmError("corrupt", "missing END chunk");
  }
  return link(nodes, parentOf, "binary");
}

function link(nodes: Map<number, RNode>, parentOf: Map<number, number>, format: RModel["format"]): RModel {
  const roots: RNode[] = [];
  for (const node of nodes.values()) {
    const p = parentOf.get(node.ref);
    const parent = p === undefined || p === node.ref ? undefined : nodes.get(p);
    // a parent loop would make the tree infinite: such nodes become roots
    if (parent && !isAncestor(node, parent, parentOf, nodes)) parent.children.push(node); else roots.push(node);
  }
  return { format, roots, count: nodes.size };
}

function isAncestor(node: RNode, of: RNode, parentOf: Map<number, number>, nodes: Map<number, RNode>): boolean {
  let cur: RNode | undefined = of;
  for (let i = 0; cur && i < LIMITS.instances; i++) {
    if (cur === node) return true;
    const p = parentOf.get(cur.ref);
    cur = p === undefined ? undefined : nodes.get(p);
  }
  return false;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function xmlText(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
    return ENT[e.toLowerCase()] ?? m;
  });
}
const attr = (attrs: string, key: string) => new RegExp(`\\b${key}\\s*=\\s*"([^"]*)"`).exec(attrs)?.[1];

function parseXml(text: string): RModel {
  if (!/^\s*<roblox[\s>]/.test(text)) throw new RbxmError("format", "not a Roblox model file");
  const nodes = new Map<number, RNode>();
  const parentOf = new Map<number, number>();
  const stack: RNode[] = [];
  let prop: { tag: string; name: string; text: string; depth: number } | null = null;
  let depth = 0;
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  for (let m: RegExpExecArray | null; (m = re.exec(text)); ) {
    if (m[1] !== undefined) { if (prop) prop.text += m[1]; continue; }
    if (m[6] !== undefined) { if (prop) prop.text += xmlText(m[6]); continue; }
    if (!m[3]) continue; // comment or declaration
    const closing = m[2] === "/", tag = m[3], selfClose = m[5] === "/";
    if (!closing) {
      if (tag === "Item") {
        if (nodes.size >= LIMITS.instances) throw new RbxmError("too-big", "too many instances");
        const className = attr(m[4], "class") ?? "Instance";
        const node: RNode = { ref: nodes.size, className, name: className, props: [], children: [] };
        nodes.set(node.ref, node);
        const parent = stack[stack.length - 1];
        if (parent) parentOf.set(node.ref, parent.ref);
        if (!selfClose) stack.push(node);
      } else if (!prop && stack.length && attr(m[4], "name") !== undefined && !selfClose) {
        prop = { tag, name: attr(m[4], "name")!, text: "", depth };
      }
      if (!selfClose) depth++;
    } else {
      depth--;
      if (tag === "Item") stack.pop();
      else if (prop && tag === prop.tag && depth === prop.depth) {
        const node = stack[stack.length - 1], v = prop.text.trim();
        if (node && prop.name === "Name") node.name = v || node.className;
        else if (node && keepProp(prop.name, v)) node.props.push([prop.name, v]);
        prop = null;
      }
    }
  }
  return link(nodes, parentOf, "xml");
}

/** Parse a model file's bytes (binary or XML). Throws RbxmError with a code the UI turns into plain words. */
export function parseModel(bytes: Uint8Array): RModel {
  if (!bytes.length) throw new RbxmError("empty", "the file is empty");
  if (bytes.length > LIMITS.bytes) throw new RbxmError("too-big", "the file is too large to show");
  if (startsWith(bytes, MAGIC)) return parseBinary(bytes);
  return parseXml(utf8(bytes));
}

/** Asset ids referenced by a property value: rbxassetid://N, ...?id=N, /asset/N. */
export function assetIdsIn(value: string): number[] {
  const out: number[] = [];
  for (const m of value.matchAll(/(?:rbxassetid:\/\/|[?&]id=|\/asset\/)(\d{1,20})/gi)) {
    const n = Number(m[1]);
    if (Number.isSafeInteger(n) && n > 0 && !out.includes(n)) out.push(n);
  }
  return out;
}

/** Every content reference in the tree, in tree order: { path, prop, id }. */
export function contentRefs(model: RModel, max = 200): { path: string; prop: string; id: number }[] {
  const out: { path: string; prop: string; id: number }[] = [];
  const walk = (n: RNode, path: string) => {
    for (const [prop, v] of n.props) for (const id of assetIdsIn(v)) if (out.length < max && !out.some((x) => x.id === id && x.prop === prop)) out.push({ path, prop, id });
    for (const k of n.children) walk(k, `${path}.${k.name}`);
  };
  for (const r of model.roots) walk(r, r.name);
  return out;
}
