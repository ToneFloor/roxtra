// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (accessory refinement matrix JD ~253780-253788: T(position) S(scale) then the rotation conjugated into the attachment frame; setAccessoryRefinement Euler "YXZ" in degrees ~254787-254798; gizmo snap steps NA {position 0.05, rotation 5, scale 0.05} ~269560 and applySnap "Shift switches snap" ~269733-269737), src/main-deferred/chunk-118.js (accessory editor card: per-section "Modified" ~20004-20017, scale shown in % ~22243, "Snap to steps. Hold Shift while dragging to switch." ~20155, Currently Wearing / Facial Animation / Recently Equipped / Recently Added ~18406-18553, 411-457). 
// The handles on an accessory: how a drag becomes a position, turn or size, and how the 3D preview shows it. Matrices are 4x4, column by column.
import { clampRefine, REFINE_DEFAULT, type Axis, type Bounds, type Refine, type Vec } from "./refine";
export type { Axis };

// ── one refine value ─────────────────────────────────────────────────────────
export type Mode = "move" | "rotate" | "scale";
/** RoGold's gizmo snap steps (studs, degrees, scale factor). Shift while dragging switches snap. */
export const SNAP = { position: 0.05, rotation: 5, scale: 0.05 } as const;
export const snapTo = (v: number, step: number) => Math.round(Math.round(v / step) * step * 10000) / 10000;
export const isDefault = (r: Refine, k: keyof Refine) => (["X", "Y", "Z"] as const).every((a) => Math.abs(r[k][a] - REFINE_DEFAULT[k][a]) < 0.0005);
/** Uniform scale (Roblox renders one factor): all three axes, clamped to the tightest bounds. */
export function withScale(r: Refine, s: number, b: Bounds): Refine {
  const lo = Math.max(b.scale.X[0], b.scale.Y[0], b.scale.Z[0]), hi = Math.min(b.scale.X[1], b.scale.Y[1], b.scale.Z[1]);
  const v = Math.round(Math.max(lo, Math.min(hi, Number.isFinite(s) ? s : 1)) * 1000) / 1000;
  return { ...r, scale: { X: v, Y: v, Z: v } };
}
/** One gizmo drag step from the value at drag start: move (studs), rotate (degrees) or scale (factor), snapped, clamped. */
export function applyGizmo(start: Refine, mode: Mode, axis: Axis, amount: number, snap: boolean, b: Bounds): Refine {
  if (mode === "scale") { const s = start.scale.X * amount; return withScale(start, snap ? snapTo(s, SNAP.scale) : s, b); }
  const k = mode === "move" ? "position" : "rotation", step = mode === "move" ? SNAP.position : SNAP.rotation;
  const v = start[k][axis] + amount;
  return clampRefine({ ...start, [k]: { ...start[k], [axis]: snap ? snapTo(v, step) : v } }, b);
}

// ── preview matrices (4x4, column-major, like WebGL) ─────────────────────────
export type V3 = [number, number, number];
type N = number;
export type M4 = [N, N, N, N, N, N, N, N, N, N, N, N, N, N, N, N];
export const IDENT: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a: M4, b: M4): M4 {
  const o = new Array(16).fill(0) as M4;
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!; o[c * 4 + r] = s; }
  return o;
}
export const translate = (v: V3): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1];
const diag = (x: number, y: number, z: number): M4 => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export const apply = (m: M4, p: V3): V3 => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
/** Roblox Euler "YXZ" in degrees: R = Ry * Rx * Rz (rotate about Z first, then X, then Y). */
export function eulerYXZ(r: Vec): M4 {
  const [x, y, z] = [r.X, r.Y, r.Z].map((d) => (d * Math.PI) / 180) as V3;
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  const Rx: M4 = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1], Ry: M4 = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1], Rz: M4 = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return mul(Ry, mul(Rx, Rz));
}
const transpose3 = (m: M4): M4 => [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];

/** World directions of the accessory frame: r = Roblox +X (the avatar's right), u = +Y (up), b = +Z (the avatar's back). */
export type Basis = { r: V3; u: V3; b: V3 };
const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** The avatar faces Roblox's thumbnail camera: forward = toward the camera (flattened), back = the opposite. Default: facing +Z. */
export function basisFrom(center: V3, cam?: V3 | null): Basis {
  let f: V3 = [0, 0, 1];
  if (cam) { const dx = cam[0] - center[0], dz = cam[2] - center[2]; if (Math.hypot(dx, dz) > 1e-6) f = norm([dx, 0, dz]); }
  const b: V3 = [-f[0], 0, -f[2]], u: V3 = [0, 1, 0];
  return { r: norm([u[1] * b[2] - u[2] * b[1], u[2] * b[0] - u[0] * b[2], u[0] * b[1] - u[1] * b[0]]), u, b };
}
const basisM = (B: Basis): M4 => [...B.r, 0, ...B.u, 0, ...B.b, 0, 0, 0, 0, 1];
const local = (B: Basis, v: Vec): V3 => [B.r[0] * v.X + B.u[0] * v.Y + B.b[0] * v.Z, B.r[1] * v.X + B.u[1] * v.Y + B.b[1] * v.Z, B.r[2] * v.X + B.u[2] * v.Y + B.b[2] * v.Z];
/** World matrix of a refinement around the part's unrefined centre c0: T(c0 + B·p) · B·S·R·Bᵀ · T(-c0) (RoGold JD order: translate, scale, rotate). */
export function refineMatrix(c0: V3, B: Basis, r: Refine): M4 {
  const Bm = basisM(B), p = local(B, r.position);
  const lin = mul(Bm, mul(diag(r.scale.X, r.scale.Y, r.scale.Z), mul(eulerYXZ(r.rotation), transpose3(Bm))));
  return mul(translate([c0[0] + p[0], c0[1] + p[1], c0[2] + p[2]]), mul(lin, translate([-c0[0], -c0[1], -c0[2]])));
}
/** Inverse of refineMatrix (rotation transposed, scale inverted, translations undone). */
export function refineInverse(c0: V3, B: Basis, r: Refine): M4 {
  const Bm = basisM(B), p = local(B, r.position), s = (v: number) => (Math.abs(v) > 1e-9 ? 1 / v : 1);
  const lin = mul(Bm, mul(transpose3(eulerYXZ(r.rotation)), mul(diag(s(r.scale.X), s(r.scale.Y), s(r.scale.Z)), transpose3(Bm))));
  return mul(translate(c0), mul(lin, translate([-c0[0] - p[0], -c0[1] - p[1], -c0[2] - p[2]])));
}
/**
 * Preview transform for a part Roblox rendered with refinement `shown` (its box centre is `center`), now edited to `want`:
 * want · shown⁻¹ about the unrefined centre. Identity when nothing changed. This is a client-side approximation (Roblox turns the
 * accessory about its attachment point, the preview about the part's centre); Save sends the real values.
 */
export function deltaMatrix(center: V3, B: Basis, shown: Refine, want: Refine): M4 {
  const p = local(B, shown.position);
  const c0: V3 = [center[0] - p[0], center[1] - p[1], center[2] - p[2]];
  return mul(refineMatrix(c0, B, want), refineInverse(c0, B, shown));
}

// ── gizmo (screen space, CSS px, y down) ─────────────────────────────────────
type P2 = [number, number];
/** Studs moved along an axis whose 1-stud screen vector is `s`, for a mouse move `d` (projection onto the axis; 0 when the axis points at the camera). */
export const axisDelta = (s: P2, d: P2): number => { const l2 = s[0] * s[0] + s[1] * s[1]; return l2 < 1e-6 ? 0 : (d[0] * s[0] + d[1] * s[1]) / l2; };
/** Orientation of a projected ring (shoelace sign): +1 or -1, so a mouse sweep turns the ring the way it looks. */
export const ringSign = (pts: P2[]): 1 | -1 => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i]!, q = pts[(i + 1) % pts.length]!; a += p[0] * q[1] - q[0] * p[1]; } return a < 0 ? -1 : 1; };
/** Signed screen angle (degrees) swept from p0 to p1 around c. */
export const sweep = (c: P2, p0: P2, p1: P2): number => {
  const ax = p0[0] - c[0], ay = p0[1] - c[1], bx = p1[0] - c[0], by = p1[1] - c[1];
  return (Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180) / Math.PI;
};
/** Uniform scale factor of a drag: distance from the centre now / at the start (never from a point closer than 8 px). */
export const scaleRatio = (c: P2, p0: P2, p1: P2): number => Math.hypot(p1[0] - c[0], p1[1] - c[1]) / Math.max(8, Math.hypot(p0[0] - c[0], p0[1] - c[1]));
/** The two in-plane directions of the ring for one axis, ordered so (a1 × a2) = the axis (a positive angle turns a1 toward a2). */
export const ringPlane = (B: Basis, ax: Axis): [V3, V3] => (ax === "X" ? [B.u, B.b] : ax === "Y" ? [B.b, B.r] : [B.r, B.u]);
export const axisDir = (B: Basis, ax: Axis): V3 => (ax === "X" ? B.r : ax === "Y" ? B.u : B.b);
