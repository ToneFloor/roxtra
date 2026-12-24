// Makeup: a picture made for the cage of a head, so it fits any head. Every point of the head gets the place in the picture of the cage's point beside it.
import { CAP } from "./caps";
import { point, type V3 } from "./math";
import type { Mesh } from "./mesh";
import type { CF } from "./rbxm";

/** A point of the head this far from the cage, or looking the other way, is inside the mouth or behind an eye. */
const NEAR = 0.12;
/** For every point of the head: the corners of the nearest triangle of the cage and how much each counts. Six numbers, the first -1 where none is near. */
export type Beside = Float32Array;
export function beside(head: Mesh, at: CF, cage: Mesh, cageAt: CF): Beside {
  if (head.pos.length / 3 * cage.idx.length / 3 > CAP.cheek) throw new Error("too much for one head");
  const C = new Float64Array(cage.pos.length), T = cage.idx, out = new Float32Array(head.pos.length * 2).fill(-1); for (let i = 0; i < C.length; i += 3) C.set(point(cageAt, cage.pos[i]!, cage.pos[i + 1]!, cage.pos[i + 2]!), i);
  const o = point(at, 0, 0, 0), box = new Float64Array(T.length * 2); // around each triangle, NEAR wider: a point outside is too far from it
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const v = [0, 1, 2].map((i) => C[T[t + i]! * 3 + k]!); box[t * 2 + k] = Math.min(...v) - NEAR; box[t * 2 + 3 + k] = Math.max(...v) + NEAR; }
  for (let i = 0; i < head.pos.length; i += 3) {
    const [x, y, z] = point(at, head.pos[i]!, head.pos[i + 1]!, head.pos[i + 2]!), m = point(at, head.nor[i]!, head.nor[i + 1]!, head.nor[i + 2]!), nx = m[0] - o[0], ny = m[1] - o[1], nz = m[2] - o[2]; let best = NEAR * NEAR;
    for (let t = 0; t < T.length; t += 3) {
      const n = t * 2; if (y < box[n + 1]! || y > box[n + 4]! || x < box[n]! || x > box[n + 3]! || z < box[n + 2]! || z > box[n + 5]!) continue;
      const a = T[t]! * 3, b = T[t + 1]! * 3, c = T[t + 2]! * 3, ax = C[a]!, ay = C[a + 1]!, az = C[a + 2]!, ux = C[b]! - ax, uy = C[b + 1]! - ay, uz = C[b + 2]! - az, vx = C[c]! - ax, vy = C[c + 1]! - ay, vz = C[c + 2]! - az;
      if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz <= 0) continue;
      // the nearest point of the triangle: inside it, or else on one of its sides
      const wx = x - ax, wy = y - ay, wz = z - az, uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz, det = uu * vv - uv * uv || 1e-12;
      let p = (vv * wu - uv * wv) / det, q = (uu * wv - uv * wu) / det;
      if (p < 0 || q < 0 || p + q > 1) {
        const on = (n: number, d: number) => Math.max(0, Math.min(1, n / (d || 1e-12))), r = on(uu - uv - wu + wv, uu - 2 * uv + vv), s = on(wu, uu), k = on(wv, vv); let least = Infinity; // r: along the side b to c
        for (let side = 0; side < 3; side++) { const e = side === 0 ? s : side === 1 ? 0 : 1 - r, f = side === 0 ? 0 : side === 1 ? k : r, d = (wx - ux * e - vx * f) ** 2 + (wy - uy * e - vy * f) ** 2 + (wz - uz * e - vz * f) ** 2; if (d < least) { least = d; p = e; q = f; } }
      }
      const d = (wx - ux * p - vx * q) ** 2 + (wy - uy * p - vy * q) ** 2 + (wz - uz * p - vz * q) ** 2; if (d < best) { best = d; const o = i * 2; out[o] = a / 3; out[o + 1] = b / 3; out[o + 2] = c / 3; out[o + 3] = 1 - p - q; out[o + 4] = p; out[o + 5] = q; }
    }
  }
  return out;
}
/** The head's triangles that get something of the picture. `only`: the cage it was made for, which leaves out the places it doesn't have. */
export function makeup(head: Mesh, by: Beside, cage: Mesh, only: Mesh | null, lo: number[] | null, hi: number[] | null): Mesh {
  const n = cage.uv.length / 2, name = (m: Mesh, i: number) => `${Math.round(m.uv[i * 2]! * 2048)} ${Math.round(m.uv[i * 2 + 1]! * 2048)}`, there = only && new Set(Array.from({ length: only.uv.length / 2 }, (_, i) => name(only, i))), ok = Array.from({ length: n }, (_, i) => !there || there.has(name(cage, i)));
  const far = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < n; i++) if (ok[i]) for (const k of [0, 1]) { far[k] = Math.min(far[k]!, cage.uv[i * 2 + k]!); far[k + 2] = Math.max(far[k + 2]!, cage.uv[i * 2 + k]!); }
  const from = [0, 1].map((k) => Number.isFinite(lo?.[k]) ? lo![k]! : far[k]!), long = [0, 1].map((k) => (Number.isFinite(hi?.[k]) ? hi![k]! : far[k + 2]!) - from[k]! || 1), uv = new Float32Array(head.uv.length), good = new Uint8Array(uv.length / 2);
  for (let i = 0; i < good.length; i++) {
    const o = i * 6, c = [by[o]!, by[o + 1]!, by[o + 2]!]; if (c[0]! < 0 || c.some((v) => !ok[v])) continue; good[i] = 1;
    for (const k of [0, 1]) uv[i * 2 + k] = (c.reduce((s, v, j) => s + cage.uv[v * 2 + k]! * by[o + 3 + j]!, 0) - from[k]!) / long[k]!;
  }
  const idx: number[] = [];
  for (let t = 0; t < head.idx.length; t += 3) {
    const c = [head.idx[t]!, head.idx[t + 1]!, head.idx[t + 2]!]; if (c.some((v) => !good[v])) continue;
    const fits = (k: number) => { const p = uv[c[0]! * 2 + k]!, q = uv[c[1]! * 2 + k]!, r = uv[c[2]! * 2 + k]!, low = Math.min(p, q, r), high = Math.max(p, q, r); return low < 1 && high > 0 && high - low < 0.5; }; if (fits(0) && fits(1)) idx.push(...c); // a wide jump is a seam of the cage
  }
  return { ...head, uv, idx: Uint32Array.from(idx) };
}
