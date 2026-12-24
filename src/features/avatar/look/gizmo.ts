// From a drag on a handle to a new place, turn or size, and how the 3D preview shows it before Roblox has drawn it.
import { ID, inv, matrix, mul, orient, scaled } from "../editor/engine/math";
import { AXES, clampRefine, REFINE_DEFAULT, type Axis, type Bounds, type Refine, type Vec } from "./refine";

export type { Axis };
export type Mode = "move" | "rotate" | "scale";
export type V3 = [number, number, number];
/** Column by column, the move last. */
export type M4 = readonly number[];
/** The avatar's right, up and back in the preview's world: Roblox's +X, +Y, +Z. */
export type Basis = { r: V3; u: V3; b: V3 };
type P2 = readonly [number, number];

// ── one value ──
/** Every published limit is a multiple, so a snapped item can reach it. */
export const SNAP = { position: 0.025, rotation: 3, scale: 0.04 } as const;
export const snapTo = (value: number, step: number): number => Number((Math.round(value / step) * step).toFixed(6)) + 0; // + 0: never -0
/** One key press: at least to the next step that way. Less than half a step would snap back to where it was. */
export function keyTo(from: number, to: number, step: number): number {
  const up = to > from, next = snapTo((up ? Math.floor(from / step + 1e-6) + 1 : Math.ceil(from / step - 1e-6) - 1) * step, step);
  return Math[up ? "max" : "min"](snapTo(to, step), next);
}

/** To thousandths, as it goes to Roblox. */
export const isDefault = (refine: Refine, kind: keyof Refine): boolean => AXES.every((a) => Math.abs(refine[kind][a] - REFINE_DEFAULT[kind][a]) < 5e-4);
const copy = (r: Refine): Refine => ({ position: { ...r.position }, rotation: { ...r.rotation }, scale: { ...r.scale } });
const even = (v: number): Vec => ({ X: v, Y: v, Z: v });
/** Roblox draws one size, never three. */
const sizeOf = ({ scale }: Refine): number => AXES.reduce((sum, a) => sum + scale[a], 0) / AXES.length;

export function withScale(refine: Refine, size: number, bounds: Bounds): Refine {
  const { X, Y, Z } = bounds.scale, all: [number, number] = [Math.max(X[0], Y[0], Z[0]), Math.min(X[1], Y[1], Z[1])];
  return { ...copy(refine), scale: clampRefine({ ...refine, scale: even(size) }, { ...bounds, scale: { X: all, Y: all, Z: all } }).scale };
}
/** `amount` is the whole drag since `start`, so a mouse that comes back from beyond a limit is right again. */
export function applyGizmo(start: Refine, mode: Mode, axis: Axis, amount: number, snap: boolean, bounds: Bounds): Refine {
  const next = copy(start), snapped = (v: number, step: number) => snap ? snapTo(v, step) : v;
  if (Math.abs(amount - (mode === "scale" ? 1 : 0)) < 1e-6) return next; // back where it began: snapping would move it, and three saved sizes stay. Added up angles leave a rest
  if (mode === "scale") return withScale(start, snapped(sizeOf(start) * amount, SNAP.scale), bounds);
  const k = mode === "move" ? "position" : "rotation";
  next[k][axis] = snapped(start[k][axis] + amount, SNAP[k]);
  next[k][axis] = clampRefine(next, bounds)[k][axis];
  return next;
}

// ── the 3D preview ──
export const IDENT: M4 = matrix(ID);
export function apply(m: M4, [x, y, z]: Readonly<V3>): V3 {
  const row = (i: number) => m[i]! * x + m[i + 4]! * y + m[i + 8]! * z + m[i + 12]!;
  return [row(0), row(1), row(2)];
}
/** The avatar faces the camera, seen from above. No camera, or one straight above or below: it looks along +Z. */
export function basisFrom(center: Readonly<V3>, camera?: Readonly<V3> | null): Basis {
  const x = camera ? center[0] - camera[0] : 0, z = camera ? center[2] - camera[2] : 0, far = Math.hypot(x, z), b: V3 = far > 1e-6 ? [x / far, 0, z / far] : [0, 0, -1];
  return { r: [b[2], 0, -b[0]], u: [0, 1, 0], b };
}
export const axisDir = (basis: Basis, axis: Axis): V3 => ({ X: basis.r, Y: basis.u, Z: basis.b })[axis];
/** A positive angle turns the first towards the second. */
export const ringPlane = ({ r, u, b }: Basis, axis: Axis): [V3, V3] => axis === "X" ? [u, b] : axis === "Y" ? [b, r] : [r, u];

/** Turn and size go around the middle of the part, which only the position moves. */
export function deltaMatrix(center: Readonly<V3>, { r, u, b }: Basis, shown: Refine, want: Refine): M4 {
  const frame = [...center, r[0], u[0], b[0], r[1], u[1], b[1], r[2], u[2], b[2]], turn = ({ rotation: v }: Refine) => orient(v.X, v.Y, v.Z);
  const size = (v: Refine) => Math.max(sizeOf(v), 0.01), k = size(want) / size(shown); // a saved 0 can't be divided by
  const there = mul(mul(turn(want), inv(turn(shown))), scaled(k, k, k)), p = want.position, q = shown.position;
  there.splice(0, 3, p.X - q.X, p.Y - q.Y, p.Z - q.Z);
  return matrix(mul(mul(frame, there), inv(frame)));
}

// ── the mouse ──
/** Studs. An axis that points almost at the camera is only a few px long: one pixel would be a leap, so it counts as 24 px a stud and the item moves slower than the pointer. */
export function axisDelta([x, y]: P2, moved: P2): number {
  const px = Math.hypot(x, y);
  return px < 1 ? 0 : (moved[0] * x + moved[1] * y) / (px * Math.max(px, 24));
}
/** 1: clockwise as the user sees it. */
export function ringSign(points: readonly P2[]): 1 | -1 {
  let area = 0;
  points.forEach(([x, y], i) => { const [p, q] = points[(i + 1) % points.length]!; area += x * q - p * y; });
  return area < -1e-6 ? -1 : 1; // a ring seen from its edge has only noise
}
/** Degrees, clockwise positive. Past half a turn the sign changes: add up small ones. */
export function sweep(centre: P2, from: P2, to: P2): number {
  const onCentre = (p: P2) => p[0] === centre[0] && p[1] === centre[1], heading = (p: P2) => Math.atan2(p[1] - centre[1], p[0] - centre[0]) / (2 * Math.PI);
  if (onCentre(from) || onCentre(to)) return 0; // no direction there
  const turns = heading(to) - heading(from);
  return (turns - Math.round(turns)) * 360; // the short way round
}
/** Nearer than 16 px to the centre it counts as 16, or a tiny movement there would be a leap. */
export function scaleRatio([x, y]: P2, from: P2, to: P2): number {
  const a = Math.hypot(from[0] - x, from[1] - y);
  return 1 + (Math.hypot(to[0] - x, to[1] - y) - a) / Math.max(a, 16);
}
