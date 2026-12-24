// Unpacks one Zstandard frame (RFC 8878). Newer model files may use it, and an extension page may not run the WebAssembly decoder three.js brings.
const bad = () => new Error("Broken Zstandard data");

/** Bits read from the end to the start, as Huffman and FSE streams are written. Before the start there are zeros. */
class Back {
  at: number;
  constructor(readonly b: Uint8Array) { const last = b[b.length - 1]; if (!last) throw bad(); this.at = b.length * 8 - 8 + 31 - Math.clz32(last); }
  bits(n: number): number {
    if (n > 24) { const hi = this.bits(n - 24); return hi * 2 ** 24 + this.bits(24); }
    this.at -= n; if (!n) return 0;
    let at = this.at, take = n, shift = 0; if (at < 0) { shift = -at; take += at; at = 0; if (take <= 0) return 0; }
    const i = at >> 3, v = (this.b[i]! | (this.b[i + 1] ?? 0) << 8 | (this.b[i + 2] ?? 0) << 16 | (this.b[i + 3] ?? 0) << 24) >>> (at & 7);
    return (v & (1 << take) - 1) << shift;
  }
}
type Table = { log: number; sym: Uint8Array; bits: Uint8Array; base: Uint16Array };
function table(p: readonly number[], log: number): Table {
  const size = 1 << log, sym = new Uint8Array(size), bits = new Uint8Array(size), base = new Uint16Array(size), next = p.map((n) => n < 0 ? 1 : n), step = (size >> 1) + (size >> 3) + 3;
  let high = size - 1, at = 0;
  p.forEach((n, s) => { if (n < 0) sym[high--] = s; });
  p.forEach((n, s) => { for (let k = 0; k < n; k++) { sym[at] = s; do at = at + step & size - 1; while (at > high); } });
  if (at) throw bad();
  for (let i = 0; i < size; i++) { const n = next[sym[i]!]!++; bits[i] = log - (31 - Math.clz32(n)); base[i] = (n << bits[i]!) - size; }
  return { log, sym, bits, base };
}
const one = (s: number): Table => ({ log: 0, sym: Uint8Array.of(s), bits: Uint8Array.of(0), base: Uint16Array.of(0) });
/** The written form of a table: how often each symbol comes. Gives the table and the bytes it took. */
function readTable(b: Uint8Array, most: number): [Table, number] {
  let at = 0; const bits = (n: number) => { const i = at >> 3; if (i >= b.length) throw bad(); const v = ((b[i]! | (b[i + 1] ?? 0) << 8 | (b[i + 2] ?? 0) << 16) >>> (at & 7)) & (1 << n) - 1; at += n; return v; };
  const log = bits(4) + 5, p: number[] = []; if (log > most) throw bad();
  for (let left = (1 << log) + 1; left > 1;) {
    const n = 32 - Math.clz32(left), low = (1 << n) - 1 - left; let v = bits(n - 1);
    if (v >= low) { v += bits(1) << n - 1; if (v >= 1 << n - 1) v -= low; }
    const count = v - 1; p.push(count); left -= Math.abs(count); if (left < 1 || p.length > 256) throw bad();
    if (!count) for (let r = 3; r === 3;) { r = bits(2); for (let k = 0; k < r; k++) p.push(0); if (p.length > 256) throw bad(); }
  }
  return [table(p, log), at + 7 >> 3];
}
type Huff = { log: number; sym: Uint8Array; bits: Uint8Array };
function readHuff(b: Uint8Array): [Huff, number] {
  const head = b[0]!, w: number[] = []; let used = 1;
  if (head >= 128) { const n = head - 127; used += n + 1 >> 1; for (let i = 0; i < n; i++) { const x = b[1 + (i >> 1)]!; w.push(i & 1 ? x & 15 : x >> 4); } } else {
    used += head; const [t, n] = readTable(b.subarray(1, used), 6), r = new Back(b.subarray(1 + n, used)), s = [r.bits(t.log), r.bits(t.log)];
    for (let i = 0; ; i ^= 1) { w.push(t.sym[s[i]!]!); const k = t.bits[s[i]!]!; if (r.at < k) { w.push(t.sym[s[i ^ 1]!]!); break; } s[i] = t.base[s[i]!]! + r.bits(k); if (w.length > 255) throw bad(); }
  }
  const sum = w.reduce((n, x) => n + (x ? 1 << x - 1 : 0), 0), log = 32 - Math.clz32(sum), rest = (1 << log) - sum; if (!sum || log > 11 || rest & rest - 1) throw bad();
  w.push(32 - Math.clz32(rest));
  const sym = new Uint8Array(1 << log), bits = new Uint8Array(1 << log); let at = 0;
  for (let k = 1; k <= log; k++) w.forEach((x, s) => { if (x === k) { sym.fill(s, at, at + (1 << k - 1)); bits.fill(log + 1 - k, at, at + (1 << k - 1)); at += 1 << k - 1; } });
  return [{ log, sym, bits }, used];
}
function stream(h: Huff, b: Uint8Array, out: Uint8Array): void {
  const r = new Back(b), mask = (1 << h.log) - 1; let s = r.bits(h.log);
  for (let i = 0; i < out.length; i++) { out[i] = h.sym[s]!; const n = h.bits[s]!; s = (s << n | r.bits(n)) & mask; }
}
const LL = [16, 18, 20, 22, 24, 28, 32, 40, 48, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536], LLB = [1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const ML = [35, 37, 39, 41, 43, 47, 51, 59, 67, 83, 99, 131, 259, 515, 1027, 2051, 4099, 8195, 16387, 32771, 65539], MLB = [1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const many = (n: number, v: number) => Array<number>(n).fill(v);
const USUAL = [() => table([4, 3, ...many(11, 2), 1, 1, 1, ...many(9, 2), 3, 2, ...many(5, 1), ...many(4, -1)], 6), () => table([...many(6, 1), 2, 2, 2, ...many(15, 1), ...many(5, -1)], 5), () => table([1, 4, 3, ...many(6, 2), ...many(37, 1), ...many(7, -1)], 6)], MOST = [9, 8, 9];

export function zstd(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size), flags = src[4]!, whole = flags >> 5 & 1, fcs = flags >> 6;
  let i = 5 + (whole ? 0 : 1) + [0, 1, 2, 4][flags & 3]! + (fcs ? 1 << fcs : whole), o = 0, huff: Huff | null = null;
  const tables: (Table | null)[] = [null, null, null], rep = [1, 4, 8];
  for (let last = 0; !last;) {
    if (i + 3 > src.length) throw bad();
    const head = src[i]! | src[i + 1]! << 8 | src[i + 2]! << 16, kind = head >> 1 & 3, n = head >> 3; last = head & 1; i += 3;
    if (kind === 1) { if (o + n > size) throw bad(); out.fill(src[i++]!, o, o += n); continue; }
    const b = src.subarray(i, i += n); if (b.length !== n || kind === 3) throw bad();
    if (!kind) { if (o + n > size) throw bad(); out.set(b, o); o += n; continue; }
    // the bytes that are not copies
    const type = b[0]! & 3, form = b[0]! >> 2 & 3; let at: number, lit: Uint8Array;
    if (type < 2) {
      const count = form & 1 ? b[0]! >> 4 | b[1]! << 4 | (form === 3 ? b[2]! << 12 : 0) : b[0]! >> 3; at = form & 1 ? form === 3 ? 3 : 2 : 1;
      if (count > size) throw bad();
      if (type) lit = new Uint8Array(count).fill(b[at++]!); else lit = b.subarray(at, at += count);
    } else {
      const w = form < 2 ? 10 : form === 2 ? 14 : 18, hs = form < 2 ? 3 : form + 2, v = Array.from(b.subarray(0, hs)).reduce((s, x, k) => s + x * 2 ** (8 * k), 0), count = Math.floor(v / 16) % 2 ** w, packed = Math.floor(v / 2 ** (4 + w));
      if (count > size || hs + packed > b.length) throw bad();
      let c = b.subarray(hs, at = hs + packed); lit = new Uint8Array(count);
      if (type === 2) { const [h, used] = readHuff(c); huff = h; c = c.subarray(used); }
      if (!huff) throw bad();
      if (!form) stream(huff, c, lit); else { const part = count + 3 >> 2; let from = 6; for (let k = 0; k < 4; k++) { const len = k < 3 ? c[2 * k]! | c[2 * k + 1]! << 8 : c.length - from; stream(huff, c.subarray(from, from += len), lit.subarray(k * part, k < 3 ? (k + 1) * part : count)); } }
    }
    // the copies
    let count = b[at++]!, l = 0; if (count > 127) count = count < 255 ? (count - 128 << 8) + b[at++]! : b[at++]! + (b[at++]! << 8) + 0x7f00;
    if (count) {
      const modes = b[at++]!;
      const [tl, to, tm] = [0, 1, 2].map((k) => { const m = modes >> 6 - 2 * k & 3; if (m === 0) tables[k] = USUAL[k]!(); else if (m === 1) tables[k] = one(b[at++]!); else if (m === 2) { const [t, used] = readTable(b.subarray(at), MOST[k]!); tables[k] = t; at += used; } if (!tables[k]) throw bad(); return tables[k]!; }) as [Table, Table, Table];
      const r = new Back(b.subarray(at)); let sl = r.bits(tl.log), so = r.bits(to.log), sm = r.bits(tm.log);
      for (let k = 0; k < count; k++) {
        const co = to.sym[so]!, cm = tm.sym[sm]!, cl = tl.sym[sl]!; if (co > 31) throw bad();
        const raw = 2 ** co + r.bits(co), len = cm < 32 ? cm + 3 : ML[cm - 32]! + r.bits(MLB[cm - 32]!), run = cl < 16 ? cl : LL[cl - 16]! + r.bits(LLB[cl - 16]!);
        let back: number;
        if (raw > 3) { back = raw - 3; rep.unshift(back); rep.length = 3; } else { const x = raw - 1 + (run ? 0 : 1); back = x === 3 ? rep[0]! - 1 : rep[x]!; if (x) { rep.splice(x === 3 ? 2 : x, 1); rep.unshift(back); } }
        if (l + run > lit.length || o + run + len > size || back > o + run || back < 1) throw bad();
        out.set(lit.subarray(l, l += run), o); o += run; for (let j = 0; j < len; j++, o++) out[o] = out[o - back]!;
        if (k < count - 1) { sl = tl.base[sl]! + r.bits(tl.bits[sl]!); sm = tm.base[sm]! + r.bits(tm.bits[sm]!); so = to.base[so]! + r.bits(to.bits[so]!); }
      }
    }
    if (o + lit.length - l > size) throw bad();
    out.set(lit.subarray(l), o); o += lit.length - l;
  }
  if (o !== size) throw bad();
  return out;
}
