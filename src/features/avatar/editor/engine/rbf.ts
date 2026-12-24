// The maths under layered clothes: a smooth bend of space through given points, and "is this skin hidden" by short rays.

/** Points spread as evenly as possible: each next one is the farthest from all before it. Two at one place would ask for two things at once. */
function spread(p: Float64Array, most: number): number[] {
  const n = p.length / 3, out: number[] = [], far = new Float64Array(n).fill(Infinity);
  for (let at = 0, best = Infinity; out.length < most && best > 1e-6 && n;) {
    out.push(at); const x = p[at * 3]!, y = p[at * 3 + 1]!, z = p[at * 3 + 2]!; best = -1;
    for (let i = 0; i < n; i++) { const a = p[i * 3]! - x, b = p[i * 3 + 1]! - y, c = p[i * 3 + 2]! - z, d = a * a + b * b + c * c; if (d < far[i]!) far[i] = d; if (far[i]! > best) { best = far[i]!; at = i; } }
  }
  return out;
}
/** The half of a bend that depends on its points alone, and most of the work: a dragged slider moves only where they go. */
export type Held = { from: Float64Array; pick: number[]; s: Float64Array; base: Float64Array; rows: Float64Array[] };
/** Measured against the last point as the origin the kernel (the plain distance) is positive definite, so half the work of a general solver is enough. */
export function hold(from: Float64Array, most: number): Held | null {
  const pick = spread(from, most), n = pick.length - 1; if (n < 3) return null;
  const s = new Float64Array(n * 3 + 3), base = new Float64Array(n), rows: Float64Array[] = []; pick.forEach((at, i) => { for (let c = 0; c < 3; c++) s[i * 3 + c] = from[at * 3 + c]!; });
  const dist = (i: number, j: number) => Math.sqrt((s[i * 3]! - s[j * 3]!) ** 2 + (s[i * 3 + 1]! - s[j * 3 + 1]!) ** 2 + (s[i * 3 + 2]! - s[j * 3 + 2]!) ** 2);
  for (let i = 0; i < n; i++) base[i] = dist(i, n);
  for (let i = 0; i < n; i++) {
    const a = new Float64Array(i + 1); rows.push(a);
    for (let j = 0; j <= i; j++) {
      const b = rows[j]!; let v = base[i]! + base[j]! - dist(i, j), k = 0; if (i === j) v += 1e-7;
      for (const e = j - 3; k < e; k += 4) v -= a[k]! * b[k]! + a[k + 1]! * b[k + 1]! + a[k + 2]! * b[k + 2]! + a[k + 3]! * b[k + 3]!;
      for (; k < j; k++) v -= a[k]! * b[k]!;
      a[j] = i === j ? Math.sqrt(Math.max(v, 1e-9)) : v / b[j]!;
    }
  }
  return { from, pick, s, base, rows };
}
/** Moves places so that every point lands on its `to`: a radial basis function with one constant step. Points between move by a mix. */
export function bend({ from, pick, s, base, rows }: Held, to: Float64Array): (p: Float64Array) => Float64Array {
  const n = pick.length - 1, o = n, w = new Float64Array(n * 3 + 3), step = [0, 0, 0]; pick.forEach((at, i) => { for (let c = 0; c < 3; c++) w[i * 3 + c] = to[at * 3 + c]! - from[at * 3 + c]!; });
  for (let c = 0; c < 3; c++) step[c] = w[o * 3 + c]!;
  for (let i = 0; i < n; i++) { const a = rows[i]!; for (let c = 0; c < 3; c++) { let v = w[i * 3 + c]! - step[c]!; for (let k = 0; k < i; k++) v -= a[k]! * w[k * 3 + c]!; w[i * 3 + c] = v / a[i]!; } }
  for (let i = n - 1; i >= 0; i--) { const a = rows[i]!; for (let c = 0; c < 3; c++) { const v = w[i * 3 + c]! /= a[i]!; for (let k = 0; k < i; k++) w[k * 3 + c]! -= a[k]! * v; } }
  // back to weights of the plain kernel -|x - s|: they add up to nothing, and the step takes the rest
  for (let c = 0; c < 3; c++) { let sum = 0, all = 0; for (let i = 0; i < n; i++) { sum += w[i * 3 + c]!; all += w[i * 3 + c]! * base[i]!; } w[o * 3 + c] = -sum; step[c]! += all; }
  return (p) => {
    const out = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!; let a = x + step[0]!, b = y + step[1]!, c = z + step[2]!;
      for (let j = 0; j < s.length; j += 3) { const u = x - s[j]!, v = y - s[j + 1]!, q = z - s[j + 2]!, d = Math.sqrt(u * u + v * v + q * q); a -= w[j]! * d; b -= w[j + 1]! * d; c -= w[j + 2]! * d; }
      out[i] = a; out[i + 1] = b; out[i + 2] = c;
    }
    return out;
  };
}

/** Outward normals of the surface itself, the same for all corners at one place (so a seam of the picture is no edge). */
export function smooth(pos: ArrayLike<number>, idx: Uint32Array, weld: Uint32Array): Float64Array {
  const out = new Float64Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t]! * 3, b = idx[t + 1]! * 3, c = idx[t + 2]! * 3, ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { const o = weld[idx[t + k]!]! * 3; out[o]! += x; out[o + 1]! += y; out[o + 2]! += z; }
  }
  for (let i = 0; i < weld.length; i++) { const o = weld[i]! * 3; if (o === i * 3) { const l = Math.hypot(out[o]!, out[o + 1]!, out[o + 2]!) || 1; out[o]! /= l; out[o + 1]! /= l; out[o + 2]! /= l; } else for (let k = 0; k < 3; k++) out[i * 3 + k] = out[o + k]!; }
  return out;
}
const welded = new WeakMap<Float32Array, Uint32Array>(), twinned = new WeakMap<Uint32Array, Int32Array>();
/** For each corner the first one at the same place. */
export function welds(pos: Float32Array): Uint32Array {
  const have = welded.get(pos); if (have) return have; const seen = new Map<string, number>(), out = new Uint32Array(pos.length / 3); welded.set(pos, out);
  for (let i = 0; i < out.length; i++) { const k = `${Math.round(pos[i * 3]! * 5e3)},${Math.round(pos[i * 3 + 1]! * 5e3)},${Math.round(pos[i * 3 + 2]! * 5e3)}`, at = seen.get(k); if (at === undefined) seen.set(k, i); out[i] = at ?? i; }
  return out;
}
/** For each side of each triangle (ab, bc, ca) an earlier triangle that has it too, or -1: what was asked along it needn't be asked again. */
export function twins(idx: Uint32Array, weld: Uint32Array): Int32Array {
  const have = twinned.get(idx); if (have) return have; const out = new Int32Array(idx.length).fill(-1), last = new Int32Array(weld.length).fill(-1), before = new Int32Array(idx.length), to = new Uint32Array(idx.length); twinned.set(idx, out);
  for (let i = 0; i < idx.length; i++) {
    const a = weld[idx[i]!]!, b = weld[idx[i % 3 === 2 ? i - 2 : i + 1]!]!, low = Math.min(a, b), high = Math.max(a, b);
    for (let e = last[low]!, left = 32; e >= 0 && left; e = before[e]!, left--) if (to[e] === high) { out[i] = Math.floor(e / 3); break; }
    to[i] = high; before[i] = last[low]!; last[low] = i;
  }
  return out;
}

const CELL = 0.14, REACH = 0.8, /** cells each way, 6.7 studs from the middle: what lies farther out shares the outermost ones */ WIDE = 96;
/** Straight up, then rings at 30 and 55 degrees. Flatter looks end in the folds of thick cloth and would keep skin that nobody sees. */
const WAYS: [number, number, number][] = [[0, 0, 1], ...([[30, 6], [55, 10]] as const).flatMap(([tilt, n]) => Array.from({ length: n }, (_, i): [number, number, number] => { const t = tilt * Math.PI / 180, r = 2 * Math.PI * i / n; return [Math.sin(t) * Math.cos(r), Math.sin(t) * Math.sin(r), Math.cos(t)]; }))].reverse() as [number, number, number][], FLAT = Float64Array.from(WAYS.flat()); // the flat ones fail first
export const ROUND = WAYS.length;
export type Cloth = { pos: Float32Array; idx: Uint32Array; /** for each triangle a bit for every body part that moves it */ bits: Uint16Array | Uint32Array; /** one can look through it */ clear: boolean };
const CLEAR = 1 << 15;
/** In place of the body parts' bits: this is the body itself. */
export const BODY = 1 << 16;
export type AskAt<T> = (x: number, y: number, z: number, nx: number, ny: number, nz: number, bits: number) => T;
/** Cloth put down piece by piece, and questions about a place on the skin, its normal and the parts that may move the cloth (`bits`). `over`: does cloth hide the place from every side?
 *  `seen` holds ROUND numbers for the place from `at` on, -1 at first: the triangles that hid it last time. While a slider moves they mostly still do, and nothing else is looked at.
 *  `up`: how far up from `back` behind the place is the first cloth? Infinity: farther than `back` + `gap`. */
export type Shade = { add(c: Cloth): void; over(x: number, y: number, z: number, nx: number, ny: number, nz: number, bits: number, seen: number[], at: number): boolean; /** the same, but only from right above, and being inside a part counts too */ above: AskAt<boolean>; up(back: number, gap: number): AskAt<number> };
const cells = new Int32Array(WIDE ** 3);
/** One at a time: they share the cells. */
export function shade(): Shade {
  // each cell is a chain: its newest triangle, and for each link the triangle and the link before it
  cells.fill(-1); const whose: number[] = [], before: number[] = [], tri: number[] = [], bit: number[] = [], cell = (v: number) => Math.floor(v / CELL) + WIDE / 2, inside = (c: number) => Math.max(0, Math.min(WIDE - 1, c));
  const add = ({ pos, idx, bits, clear }: Cloth) => { for (let t = 0; t < idx.length; t += 3) {
    const p = idx[t]! * 3, q = idx[t + 1]! * 3, r = idx[t + 2]! * 3, n = bit.length, x = pos[p]!, y = pos[p + 1]!, z = pos[p + 2]!, ex = pos[q]! - x, ey = pos[q + 1]! - y, ez = pos[q + 2]! - z, fx = pos[r]! - x, fy = pos[r + 1]! - y, fz = pos[r + 2]! - z;
    const x0 = cell(x + Math.min(0, ex, fx)), x1 = cell(x + Math.max(0, ex, fx)), y0 = cell(y + Math.min(0, ey, fy)), y1 = cell(y + Math.max(0, ey, fy)), z0 = cell(z + Math.min(0, ez, fz)), z1 = cell(z + Math.max(0, ez, fz)), vast = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 4096; // absurdly large: hides nothing
    tri.push(x, y, z, ex, ey, ez, fx, fy, fz, ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx); bit.push(vast ? 0 : bits[t / 3]! | (clear ? CLEAR : 0)); if (vast) continue;
    for (let i = inside(x0); i <= inside(x1); i++) for (let j = inside(y0); j <= inside(y1); j++) for (let k = inside(z0); k <= inside(z1); k++) { const c = (i * WIDE + j) * WIDE + k; before.push(cells[c]!); cells[c] = whose.push(n) - 1; }
  } };
  /** How far a way goes until triangle `n`, from the back of the cloth only; Infinity: past it, or farther than `least`. First the plane, which most miss, then the sides (Möller and Trumbore). */
  const hit = (n: number, x: number, y: number, z: number, a: number, b: number, c: number, least: number): number => {
    const o = n * 12, l = tri[o + 9]!, m = tri[o + 10]!, r = tri[o + 11]!, det = a * l + b * m + c * r; if (det < 1e-10) return Infinity;
    const sx = x - tri[o]!, sy = y - tri[o + 1]!, sz = z - tri[o + 2]!, t = -(sx * l + sy * m + sz * r) / det; if (t <= 0 || t >= least) return Infinity;
    const qx = sy * c - sz * b, qy = sz * a - sx * c, qz = sx * b - sy * a, u = -(tri[o + 6]! * qx + tri[o + 7]! * qy + tri[o + 8]! * qz) / det, v = (tri[o + 3]! * qx + tri[o + 4]! * qy + tri[o + 5]! * qz) / det; return u < 0 || v < 0 || u + v > 1 ? Infinity : t;
  };
  /** The nearest cloth on a way. With `seen` the first one that hides things will do, and it is remembered at `at`. */
  const ray = (x: number, y: number, z: number, a: number, b: number, c: number, bits: number, reach: number, seen: number[] | null = null, at = 0): number => {
    let best = Infinity; if (seen) { const n = seen[at]!, own = n < 0 ? 0 : bit[n] ?? 0; if (own & bits && !(own & CLEAR)) { const t = hit(n, x, y, z, a, b, c, reach); if (t < reach) return t; } }
    let i = cell(x), j = cell(y), k = cell(z); const si = a < 0 ? -1 : 1, sj = b < 0 ? -1 : 1, sk = c < 0 ? -1 : 1, da = Math.abs(CELL / a), db = Math.abs(CELL / b), dc = Math.abs(CELL / c);
    const h = WIDE / 2; let ta = ((i - h + (a > 0 ? 1 : 0)) * CELL - x) / a, tb = ((j - h + (b > 0 ? 1 : 0)) * CELL - y) / b, tc = ((k - h + (c > 0 ? 1 : 0)) * CELL - z) / c; if (!a) ta = Infinity; if (!b) tb = Infinity; if (!c) tc = Infinity;
    for (;;) {
      for (let l = cells[(inside(i) * WIDE + inside(j)) * WIDE + inside(k)]!; l >= 0; l = before[l]!) { const n = whose[l]!, own = bit[n]!; if (own & bits && !(seen && own & CLEAR)) { const t = hit(n, x, y, z, a, b, c, Math.min(best, reach)); if (t < best) { best = t; if (seen) { seen[at] = n; return t; } } } }
      if (Math.min(ta, tb, tc) > Math.min(reach, best)) return best;
      if (ta <= tb && ta <= tc) { i += si; ta += da; } else if (tb <= tc) { j += sj; tb += db; } else { k += sk; tc += dc; }
    }
  };
  return { add, over: (x, y, z, nx, ny, nz, bits, seen, at) => {
    const low = Math.abs(nx) < 0.8, sx = low ? 0 : -nz, sy = low ? nz : 0, sz = low ? -ny : nx, l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1, ux = sx / l, uy = sy / l, uz = sz / l, vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    for (let w = 0; w < ROUND; w++) { const p = FLAT[w * 3]!, q = FLAT[w * 3 + 1]!, r = FLAT[w * 3 + 2]!; if (ray(x, y, z, p * ux + q * vx + r * nx, p * uy + q * vy + r * ny, p * uz + q * vz + r * nz, bits, REACH, seen, at + w) === Infinity) return false; }
    return true;
  }, above: (x, y, z, nx, ny, nz, bits) => ray(x, y, z, nx, ny, nz, bits, 3, [-1]) < Infinity, up: (back, gap) => (x, y, z, nx, ny, nz, bits) => ray(x - nx * back, y - ny * back, z - nz * back, nx, ny, nz, bits, back + gap) };
}
