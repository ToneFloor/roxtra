// Puts meshes together in the figure's own space at rest, each point tied to the bones that move it.
import type { Box, Geo } from "./kinds";
import { inv, point, type V3 } from "./math";
import type { Mesh } from "./mesh";
import type { CF } from "./rbxm";

/** `bone`: what holds the points the mesh itself ties to nothing. `uv`: left, top, width, height in the shared picture. */
export type Baked = { mesh: Mesh; to: CF; bone: number; uv: [number, number, number, number]; area: number };
/** A short name for a long key: two different ones meet once in thousands of millions. */
export const brief = (s: string): string => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return `${(a ^ a >>> 16) >>> 0}-${(b ^ b >>> 13) >>> 0}`; };
export const NOBOX: Box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
export const grow = (a: Box, b: Box): void => { for (let k = 0; k < 3; k++) { a.lo[k] = Math.min(a.lo[k]!, b.lo[k]!); a.hi[k] = Math.max(a.hi[k]!, b.hi[k]!); } };
export function box(pos: Float32Array, to?: CF): Box {
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) { const p = to ? point(to, pos[i]!, pos[i + 1]!, pos[i + 2]!) : [pos[i]!, pos[i + 1]!, pos[i + 2]!]; for (let k = 0; k < 3; k++) { if (p[k]! < lo[k]!) lo[k] = p[k]!; if (p[k]! > hi[k]!) hi[k] = p[k]!; } }
  return { lo, hi };
}
/** Turns a normal the right way when the place also stretches: the rows of the inverse, read as columns. */
export const normalTurn = (to: CF): CF => { const i = inv(to); return [0, 0, 0, i[3]!, i[6]!, i[9]!, i[4]!, i[7]!, i[10]!, i[5]!, i[8]!, i[11]!]; };

export function bake(key: string, all: Baked[], names: Map<string, number>): Geo {
  const n = all.reduce((s, b) => s + b.mesh.pos.length / 3, 0), f = all.reduce((s, b) => s + b.mesh.idx.length, 0), tan = all.some((b) => b.mesh.tan);
  const g = { key, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), idx: new Uint32Array(f), area: new Uint8Array(n), joint: new Uint16Array(n * 4), weight: new Uint8Array(n * 4), ...(tan ? { tan: new Float32Array(n * 4) } : {}) };
  let v = 0, t = 0;
  for (const { mesh: m, to, bone, uv, area } of all) {
    const turn = normalTurn(to), count = m.pos.length / 3, on = m.bones.map((b) => names.get(b.name) ?? bone), flip = det(to) < 0;
    for (let i = 0; i < count; i++) {
      const o = v + i, p = point(to, m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!), q = point(turn, m.nor[i * 3]!, m.nor[i * 3 + 1]!, m.nor[i * 3 + 2]!), l = Math.hypot(...q) || 1;
      g.pos[o * 3] = p[0]; g.pos[o * 3 + 1] = p[1]; g.pos[o * 3 + 2] = p[2]; g.nor[o * 3] = q[0] / l; g.nor[o * 3 + 1] = q[1] / l; g.nor[o * 3 + 2] = q[2] / l;
      g.uv[o * 2] = uv[0] + m.uv[i * 2]! * uv[2]; g.uv[o * 2 + 1] = uv[1] + m.uv[i * 2 + 1]! * uv[3]; g.area[o] = area;
      if (m.joint && m.weight && on.length) for (let k = 0; k < 4; k++) { g.joint[o * 4 + k] = on[m.joint[i * 4 + k]!] ?? bone; g.weight[o * 4 + k] = m.weight[i * 4 + k]!; } else { g.joint[o * 4] = bone; g.weight[o * 4] = 255; }
      if (g.tan && m.tan) { const w = point([0, 0, 0, ...to.slice(3)], m.tan[i * 4]!, m.tan[i * 4 + 1]!, m.tan[i * 4 + 2]!), d = Math.hypot(...w) || 1; g.tan.set([w[0] / d, w[1] / d, w[2] / d, m.tan[i * 4 + 3]! < 0 ? -1 : 1], o * 4); }
    }
    for (let i = 0; i < m.idx.length; i += 3) { g.idx[t + i] = v + m.idx[i]!; g.idx[t + i + 1] = v + m.idx[i + (flip ? 2 : 1)]!; g.idx[t + i + 2] = v + m.idx[i + (flip ? 1 : 2)]!; }
    v += count; t += m.idx.length;
  }
  return g;
}
const det = (c: CF) => c[3]! * (c[7]! * c[11]! - c[8]! * c[10]!) - c[4]! * (c[6]! * c[11]! - c[8]! * c[9]!) + c[5]! * (c[6]! * c[10]! - c[7]! * c[9]!);
