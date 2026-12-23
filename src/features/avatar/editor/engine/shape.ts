// The shapes Roblox draws without a mesh file, one stud wide, as meshes of our own.
import type { Mesh } from "./mesh";

export type Shape = "box" | "ball" | "tube" | "wedge";
const made = new Map<Shape, Mesh>();
export function shape(kind: Shape): Mesh {
  const have = made.get(kind); if (have) return have;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  /** Corners in the order they turn to the left, seen from outside. */
  const face = (n: number[], ...c: number[][]) => { const b = pos.length / 3; c.forEach((p, i) => { pos.push(...p); nor.push(...n); uv.push(i === 1 || i === 2 ? 1 : 0, i < 2 ? 1 : 0); }); for (let i = 2; i < c.length; i++) idx.push(b, b + i - 1, b + i); };
  /** A ball or tube: rings of [height, radius, upward part of the normal]. */
  const round = (rings: [number, number, number][], put: (x: number, y: number, z: number) => number[], sides = 24) => { const b = pos.length / 3;
    rings.forEach(([y, r, up], j) => { for (let i = 0; i <= sides; i++) { const a = i / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), f = Math.sqrt(1 - up * up); pos.push(...put(c * r, y, s * r)); nor.push(...put(c * f, up, s * f)); uv.push(i / sides, 1 - j / (rings.length - 1)); } });
    for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < sides; i++) { const q = b + j * (sides + 1) + i, t = q + sides + 1; idx.push(q, t, q + 1, q + 1, t, t + 1); } };
  const h = 0.5;
  if (kind === "ball") round(Array.from({ length: 13 }, (_, j) => { const a = j / 12 * Math.PI - Math.PI / 2; return [Math.sin(a) * h, Math.cos(a) * h, Math.sin(a)]; }), (x, y, z) => [x, y, z]);
  else if (kind === "tube") round([[-h, 0, -1], [-h, h, -1], [-h, h, 0], [h, h, 0], [h, h, 1], [h, 0, 1]], (x, y, z) => [y, -x, z]); // Roblox's cylinder lies along X
  else {
    face([0, -1, 0], [-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]); face([0, 0, 1], [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]);
    if (kind === "box") { face([0, 1, 0], [-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h]); face([0, 0, -1], [h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]); face([1, 0, 0], [h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]); face([-1, 0, 0], [-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]); }
    else { const q = Math.SQRT1_2; face([0, q, -q], [h, -h, -h], [-h, -h, -h], [-h, h, h], [h, h, h]); face([1, 0, 0], [h, -h, h], [h, -h, -h], [h, h, h]); face([-1, 0, 0], [-h, -h, -h], [-h, -h, h], [-h, h, h]); } // high at the back, down to the front
  }
  const m: Mesh = { pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), idx: Uint32Array.from(idx), tan: null, col: null, bones: [], joint: null, weight: null, facs: null };
  made.set(kind, m); return m;
}
