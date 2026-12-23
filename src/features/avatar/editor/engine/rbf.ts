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
/** Moves places so that every `from` lands on its `to`: a radial basis function with the plain distance as kernel and one constant step. Points between
 *  move by a mix. Measured against each point as the origin the kernel is positive definite, so half the work of a general solver is enough. */
export function bend(from: Float64Array, to: Float64Array, most: number): ((p: Float64Array) => Float64Array) | null {
  const pick = spread(from, most), n = pick.length - 1; if (n < 3) return null;
  const s = new Float64Array(n * 3 + 3), w = new Float64Array(n * 3 + 3), base = new Float64Array(n), rows: Float64Array[] = [], step = [0, 0, 0];
  pick.forEach((at, i) => { for (let c = 0; c < 3; c++) { s[i * 3 + c] = from[at * 3 + c]!; w[i * 3 + c] = to[at * 3 + c]! - from[at * 3 + c]!; } });
  const dist = (i: number, j: number) => Math.sqrt((s[i * 3]! - s[j * 3]!) ** 2 + (s[i * 3 + 1]! - s[j * 3 + 1]!) ** 2 + (s[i * 3 + 2]! - s[j * 3 + 2]!) ** 2), o = n; // the last point is the origin
  for (let c = 0; c < 3; c++) step[c] = w[o * 3 + c]!;
  for (let i = 0; i < n; i++) { base[i] = dist(i, o); for (let c = 0; c < 3; c++) w[i * 3 + c]! -= step[c]!; }
  for (let i = 0; i < n; i++) {
    const a = new Float64Array(i + 1); rows.push(a);
    for (let j = 0; j <= i; j++) {
      const b = rows[j]!; let v = base[i]! + base[j]! - dist(i, j), k = 0; if (i === j) v += 1e-7;
      for (const e = j - 3; k < e; k += 4) v -= a[k]! * b[k]! + a[k + 1]! * b[k + 1]! + a[k + 2]! * b[k + 2]! + a[k + 3]! * b[k + 3]!;
      for (; k < j; k++) v -= a[k]! * b[k]!;
      a[j] = i === j ? Math.sqrt(Math.max(v, 1e-9)) : v / b[j]!;
    }
    for (let c = 0; c < 3; c++) { let v = w[i * 3 + c]!; for (let k = 0; k < i; k++) v -= a[k]! * w[k * 3 + c]!; w[i * 3 + c] = v / a[i]!; }
  }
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
/** For each corner the first one at the same place. */
export function welds(pos: ArrayLike<number>): Uint32Array {
  const seen = new Map<string, number>(), out = new Uint32Array(pos.length / 3);
  for (let i = 0; i < out.length; i++) { const k = `${Math.round(pos[i * 3]! * 5e3)},${Math.round(pos[i * 3 + 1]! * 5e3)},${Math.round(pos[i * 3 + 2]! * 5e3)}`, at = seen.get(k); if (at === undefined) seen.set(k, i); out[i] = at ?? i; }
  return out;
}

const CELL = 0.2, REACH = 0.8;
/** Straight up, then rings at 30 and 55 degrees. Flatter looks end in the folds of thick cloth and would keep skin that nobody sees. */
const WAYS: [number, number, number][] = [[0, 0, 1], ...([[30, 6], [55, 10]] as const).flatMap(([tilt, n]) => Array.from({ length: n }, (_, i): [number, number, number] => { const t = tilt * Math.PI / 180, r = 2 * Math.PI * i / n; return [Math.sin(t) * Math.cos(r), Math.sin(t) * Math.sin(r), Math.cos(t)]; }))].reverse() as [number, number, number][]; // the flat ones fail first
export type Cloth = { pos: Float32Array; idx: Uint32Array; /** for each triangle a bit for every body part that moves it */ bits: Uint16Array | Uint32Array; /** one can look through it */ clear: boolean };
const CLEAR = 1 << 15;
/** In place of the body parts' bits: this is the body itself. */
export const BODY = 1 << 16;
export type AskAt<T> = (x: number, y: number, z: number, nx: number, ny: number, nz: number, bits: number) => T;
/** Cloth put down piece by piece, and questions about a place on the skin, its normal and the parts that may move the cloth (`bits`). `over`: does cloth hide the place from every side?
 *  `up`: how far up from `back` behind the place is the first cloth? Infinity: farther than `back` + `gap`. */
export type Shade = { add(c: Cloth): void; over: AskAt<boolean>; /** the same, but only from right above, and being inside a part counts too */ above: AskAt<boolean>; up(back: number, gap: number): AskAt<number> };
export function shade(): Shade {
  const cells = new Map<number, number[]>(), tri: number[] = [], bit: number[] = [], key = (x: number, y: number, z: number) => (x + 512) << 20 | (y + 512) << 10 | (z + 512), cell = (v: number) => Math.max(-500, Math.min(500, Math.floor(v / CELL)));
  const add = ({ pos, idx, bits, clear }: Cloth) => { for (let t = 0; t < idx.length; t += 3) {
    const v = [0, 1, 2].flatMap((k) => [...pos.subarray(idx[t + k]! * 3, idx[t + k]! * 3 + 3)]), n = bit.length, lo = [0, 1, 2].map((c) => cell(Math.min(v[c]!, v[c + 3]!, v[c + 6]!))), hi = [0, 1, 2].map((c) => cell(Math.max(v[c]!, v[c + 3]!, v[c + 6]!)));
    if ((hi[0]! - lo[0]! + 1) * (hi[1]! - lo[1]! + 1) * (hi[2]! - lo[2]! + 1) > 4096) continue; // absurdly large: hides nothing
    tri.push(v[0]!, v[1]!, v[2]!, v[3]! - v[0]!, v[4]! - v[1]!, v[5]! - v[2]!, v[6]! - v[0]!, v[7]! - v[1]!, v[8]! - v[2]!); bit.push(bits[t / 3]! | (clear ? CLEAR : 0));
    for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) { const k = key(x, y, z), c = cells.get(k); if (c) c.push(n); else cells.set(k, [n]); }
  } };
  const hit = (n: number, x: number, y: number, z: number, a: number, b: number, c: number): number => { // Möller and Trumbore, from the back of the cloth only
    const o = n * 9, ex = tri[o + 3]!, ey = tri[o + 4]!, ez = tri[o + 5]!, fx = tri[o + 6]!, fy = tri[o + 7]!, fz = tri[o + 8]!, px = b * fz - c * fy, py = c * fx - a * fz, pz = a * fy - b * fx, det = ex * px + ey * py + ez * pz;
    if (det > -1e-10) return Infinity;
    const sx = x - tri[o]!, sy = y - tri[o + 1]!, sz = z - tri[o + 2]!, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) return Infinity;
    const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (a * qx + b * qy + c * qz) / det; if (v < 0 || u + v > 1) return Infinity;
    const t = (fx * qx + fy * qy + fz * qz) / det; return t > 0 ? t : Infinity;
  };
  /** The nearest cloth on a way. With `any` the first one that hides things will do. */
  const ray = (x: number, y: number, z: number, a: number, b: number, c: number, bits: number, reach: number, any: boolean): number => {
    let best = Infinity;
    let i = cell(x), j = cell(y), k = cell(z); const si = a < 0 ? -1 : 1, sj = b < 0 ? -1 : 1, sk = c < 0 ? -1 : 1, da = Math.abs(CELL / a), db = Math.abs(CELL / b), dc = Math.abs(CELL / c);
    let ta = ((i + (a > 0 ? 1 : 0)) * CELL - x) / a, tb = ((j + (b > 0 ? 1 : 0)) * CELL - y) / b, tc = ((k + (c > 0 ? 1 : 0)) * CELL - z) / c; if (!a) ta = Infinity; if (!b) tb = Infinity; if (!c) tc = Infinity;
    for (;;) {
      const here = cells.get(key(i, j, k)); if (here) for (const n of here) if (bit[n]! & bits && !(any && bit[n]! & CLEAR)) { const t = hit(n, x, y, z, a, b, c); if (t < best && t < reach) { best = t; if (any) return t; } }
      if (Math.min(ta, tb, tc) > Math.min(reach, best)) return best;
      if (ta <= tb && ta <= tc) { i += si; ta += da; } else if (tb <= tc) { j += sj; tb += db; } else { k += sk; tc += dc; }
    }
  };
  return { add, over: (x, y, z, nx, ny, nz, bits) => {
    const side = Math.abs(nx) < 0.8 ? [0, nz, -ny] : [-nz, 0, nx], l = Math.hypot(...side) || 1, ux = side[0]! / l, uy = side[1]! / l, uz = side[2]! / l, vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    for (const [p, q, r] of WAYS) if (ray(x, y, z, p * ux + q * vx + r * nx, p * uy + q * vy + r * ny, p * uz + q * vz + r * nz, bits, REACH, true) === Infinity) return false;
    return true;
  }, above: (x, y, z, nx, ny, nz, bits) => ray(x, y, z, nx, ny, nz, bits, 3, true) < Infinity, up: (back, gap) => (x, y, z, nx, ny, nz, bits) => ray(x - nx * back, y - ny * back, z - nz * back, nx, ny, nz, bits, back + gap, false) };
}
