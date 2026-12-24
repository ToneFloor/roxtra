// Places and turns as plain numbers, for the page and the worker (three.js stays out of the worker).
import type { CF } from "./rbxm";
export type V3 = [number, number, number];
export const ID: CF = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
export const at = (x: number, y: number, z: number): CF => [x, y, z, 1, 0, 0, 0, 1, 0, 0, 0, 1];
export const point = (c: CF, x: number, y: number, z: number): V3 => [c[0]! + c[3]! * x + c[4]! * y + c[5]! * z, c[1]! + c[6]! * x + c[7]! * y + c[8]! * z, c[2]! + c[9]! * x + c[10]! * y + c[11]! * z];
export function mul(a: CF, b: CF): CF {
  const r = point(a, b[0]!, b[1]!, b[2]!) as number[];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[3 + i * 3]! * b[3 + j]! + a[4 + i * 3]! * b[6 + j]! + a[5 + i * 3]! * b[9 + j]!);
  return r;
}
/** Of a turn and a move; also right when the 3x3 part stretches. */
export function inv(c: CF): CF {
  const [x, y, z, a, b, d, e, f, g, h, i, j] = c as [number, number, number, number, number, number, number, number, number, number, number, number];
  const A = f * j - g * i, B = g * h - e * j, C = e * i - f * h, det = a * A + b * B + d * C || 1e-12;
  const m = [A, d * i - b * j, b * g - d * f, B, a * j - d * h, d * e - a * g, C, b * h - a * i, a * f - b * e].map((v) => v / det);
  return [-(m[0]! * x + m[1]! * y + m[2]! * z), -(m[3]! * x + m[4]! * y + m[5]! * z), -(m[6]! * x + m[7]! * y + m[8]! * z), ...m];
}
/** Degrees, turned around X, then Y, then Z (the order of CFrame.Angles). */
export function angles(x: number, y: number, z: number): CF {
  const k = Math.PI / 180, cx = Math.cos(x * k), sx = Math.sin(x * k), cy = Math.cos(y * k), sy = Math.sin(y * k), cz = Math.cos(z * k), sz = Math.sin(z * k);
  return [0, 0, 0, cy * cz, -cy * sz, sy, cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy, sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy];
}
/** Degrees, turned around Y, then X, then Z (the order of a part's Orientation). */
export const orient = (x: number, y: number, z: number): CF => mul(mul(angles(0, y, 0), angles(x, 0, 0)), angles(0, 0, z));
export const scaled = (x: number, y: number, z: number): CF => [0, 0, 0, x, 0, 0, 0, y, 0, 0, 0, z];
/** x y z w of the turn. */
export function quat(c: CF): [number, number, number, number] {
  const [, , , a, b, d, e, f, g, h, i, j] = c as [number, number, number, number, number, number, number, number, number, number, number, number], t = a + f + j;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(i - g) / s, (d - h) / s, (e - b) / s, s / 4]; }
  if (a > f && a > j) { const s = Math.sqrt(1 + a - f - j) * 2; return [s / 4, (b + e) / s, (d + h) / s, (i - g) / s]; }
  if (f > j) { const s = Math.sqrt(1 + f - a - j) * 2; return [(b + e) / s, s / 4, (g + i) / s, (d - h) / s]; }
  const s = Math.sqrt(1 + j - a - f) * 2; return [(d + h) / s, (g + i) / s, s / 4, (e - b) / s];
}
/** Column by column, as WebGL wants it. */
export const matrix = (c: CF): number[] => [c[3]!, c[6]!, c[9]!, 0, c[4]!, c[7]!, c[10]!, 0, c[5]!, c[8]!, c[11]!, 0, c[0]!, c[1]!, c[2]!, 1];
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
