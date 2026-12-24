// A classic head's shape on a head that can move: every point keeps its direction from the middle of the head and goes as far out as the classic head does there.
import { clamp, inv, point } from "./math";
import type { Mesh } from "./mesh";
import type { CF } from "./rbxm";

/** Roblox's own items, by the names it saves. "RobloxClassic" is the shape these heads have anyway. */
export const MOLDS: Record<string, number> = { Blockhead: 6340101, Cheeks: 746767604, Chiseled: 616387160, CoolThing: 6340258, EraserHead: 6340161, FatHead: 8330389, FlatTop: 6340208, GoldenKorbloxGeneral: 104539563715616, GoldenMrRobot: 99549950831901, KnightOfChivalry: 2510300430, KnightOfCourage: 2535709102, ManHead: 86498048, MercilessNinja: 126691991840564, Narrow: 746774687, Paragon: 616398268, Peabrain: 8330578, Perfection: 6340269, Roll: 6340198, Roundy: 6340213, RoxBox: 6340154, TheEngineer: 109400765195928, Trim: 6340227, WomanHead: 86498113 };
const STEP = 0.08, DEEP = 0.06, ROUND = 72, UP = 36;

/** How far out a surface is in a direction, seen from the middle: asked every five degrees and mixed in between, which also rounds the edges a little. */
function reach(m: Mesh, at: CF): (x: number, y: number, z: number) => number {
  const P = new Float64Array(m.pos.length), T = m.idx, R = new Float64Array((ROUND + 1) * (UP + 1)); for (let i = 0; i < P.length; i += 3) P.set(point(at, m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!), i);
  for (let r = 0; r <= UP; r++) for (let q = 0; q <= ROUND; q++) {
    const el = (r / UP - 0.5) * Math.PI, az = q / ROUND * 2 * Math.PI, X = Math.cos(el) * Math.cos(az), Y = Math.sin(el), Z = Math.cos(el) * Math.sin(az); let far = 0;
    for (let t = 0; t < T.length; t += 3) { // a ray from the middle through every triangle
      const a = T[t]! * 3, b = T[t + 1]! * 3, c = T[t + 2]! * 3, ax = P[a]!, ay = P[a + 1]!, az = P[a + 2]!, ux = P[b]! - ax, uy = P[b + 1]! - ay, uz = P[b + 2]! - az, vx = P[c]! - ax, vy = P[c + 1]! - ay, vz = P[c + 2]! - az;
      const px = Y * vz - Z * vy, py = Z * vx - X * vz, pz = X * vy - Y * vx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-12) continue;
      const u = -(ax * px + ay * py + az * pz) / det; if (u < -1e-4 || u > 1.0001) continue;
      const qx = az * uy - ay * uz, qy = ax * uz - az * ux, qz = ay * ux - ax * uy, v = (X * qx + Y * qy + Z * qz) / det; if (v < -1e-4 || u + v > 1.0001) continue;
      far = Math.max(far, (vx * qx + vy * qy + vz * qz) / det);
    }
    R[r * (ROUND + 1) + q] = far;
  }
  return (x, y, z) => {
    const r = (Math.asin(clamp(y / (Math.hypot(x, y, z) || 1), -1, 1)) / Math.PI + 0.5) * UP, q = (Math.atan2(z, x) / 2 / Math.PI + 1) % 1 * ROUND, r0 = Math.min(UP - 1, Math.floor(r)), q0 = Math.min(ROUND - 1, Math.floor(q)), f = r - r0, g = q - q0, i = r0 * (ROUND + 1) + q0, j = i + ROUND + 1;
    return (R[i]! * (1 - g) + R[i + 1]! * g) * (1 - f) + (R[j]! * (1 - g) + R[j + 1]! * g) * f;
  };
}
/** `at`: the mesh in the head; `own`, `goal`: the surface these heads have and the one it gets, both in the head. */
export function mold(m: Mesh, at: CF, own: [Mesh, CF], goal: [Mesh, CF]): Mesh {
  const from = reach(...own), to = reach(...goal), back = inv(at), pos = m.pos.slice(), nor = m.nor.slice();
  const by = (x: number, y: number, z: number) => { const a = from(x, y, z), b = to(x, y, z); return a > 0 && b > 0 ? b / a : 1; };
  // what lies behind the skin, like the inside of the mouth, goes in a little more: the skin has few points and cuts corners where the new shape is rounder
  const move = (x: number, y: number, z: number) => { const p = point(at, x, y, z), k = by(...p) * (1 - DEEP * clamp((from(...p) - Math.hypot(...p)) / 0.04, 0, 1)); return { p, k, out: point(back, p[0] * k, p[1] * k, p[2] * k) }; };
  for (let i = 0; i < pos.length; i += 3) {
    const { p, k, out } = move(pos[i]!, pos[i + 1]!, pos[i + 2]!), l = Math.hypot(...p) || 1; pos.set(out, i);
    // the surface turns where the change differs from place to place
    const n = [nor[i]!, nor[i + 1]!, nor[i + 2]!], g = [0, 1, 2].map((a) => { const h = STEP * l, q = p.slice() as [number, number, number], r = p.slice() as [number, number, number]; q[a]! += h; r[a]! -= h; return (by(...q) - by(...r)) / (2 * h); }), dot = (p[0] * n[0]! + p[1] * n[1]! + p[2] * n[2]!) / k;
    const w = n.map((v, a) => v - g[a]! * dot), s = Math.hypot(...w) || 1; nor.set(w.map((v) => v / s), i);
  }
  return { ...m, pos, nor, bones: m.bones.map((b) => ({ ...b, at: [...move(b.at[0]!, b.at[1]!, b.at[2]!).out, ...b.at.slice(3)] })) };
}
