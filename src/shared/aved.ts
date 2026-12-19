// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (accessory refinement matrix JD ~253780-253788: T(position) S(scale) then the rotation conjugated into the attachment frame; setAccessoryRefinement Euler "YXZ" in degrees ~254787-254798; gizmo snap steps NA {position 0.05, rotation 5, scale 0.05} ~269560 and applySnap "Shift switches snap" ~269733-269737), src/main-deferred/chunk-118.js (accessory editor card: per-section "Modified" ~20004-20017, scale shown in % ~22243, "Snap to steps. Hold Shift while dragging to switch." ~20155, Currently Wearing / Facial Animation / Recently Equipped / Recently Added ~18406-18553, 411-457). Rewritten onto Roxtra's WAsset / gridwear / avatar3d types; no RoGold backend, licence, telemetry or branding.
// Pure logic for the ROXTRA avatar editor (content/aved.ts): the staged draft (undo / redo, dirty, rebase on top of a change Roblox made),
// the save payload, the client-side preview transform of one accessory part (4x4 column-major matrices), the transform-gizmo math, the
// "Currently Wearing" groups and the Recently Equipped / Recently Added lists. No DOM, no network: unit tested in test/unit/aved.test.mjs.
import { ACCESSORY_TYPES, LAYERED_TYPES, buildPlan, wearingPayload, type Rules, type WAsset } from "./avatareditor";
import { stableStringify } from "./avatar3d";
import { clampRefine, gridCaps, refineBounds, refineOf, toggleItem, withRefine, REFINE_DEFAULT, type GridRules, type Refine, type Vec } from "./gridwear";

// ── staged draft ─────────────────────────────────────────────────────────────
/** Undo / redo of immutable snapshots. `record(before)` is called once per finished edit (a whole drag is one step). */
export class History<T> {
  past: T[] = []; future: T[] = [];
  constructor(public cap = 100) {}
  record(before: T): void { this.past.push(before); if (this.past.length > this.cap) this.past.shift(); this.future = []; }
  undo(cur: T): T | undefined { const p = this.past.pop(); if (p !== undefined) this.future.push(cur); return p; }
  redo(cur: T): T | undefined { const n = this.future.pop(); if (n !== undefined) this.past.push(cur); return n; }
  clear(): void { this.past = []; this.future = []; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}

/** One key per worn list as Roblox would receive it (order-insensitive): equal keys = nothing to save. */
export const lookKey = (assets: WAsset[]): string => JSON.stringify(wearingPayload(assets).assets.map(stableStringify).sort());
export const sameLook = (a: WAsset[], b: WAsset[]) => lookKey(a) === lookKey(b);

/** Card click in the editor: stage it (accessories stack, single slots replace, worn ones come off). No network. */
export const stageToggle = (draft: WAsset[], item: WAsset, rules: Rules | null | undefined) => toggleItem(draft, item, rules, gridCaps(rules));

/** Facial animation on a dynamic head (79): staged as meta.staticFacialAnimation = !on. Other items unchanged. */
export function withFacial(draft: WAsset[], on: boolean): WAsset[] {
  return draft.map((a) => (a.assetType.id === 79 ? { ...a, meta: { ...a.meta, version: typeof a.meta?.version === "number" ? a.meta.version : 1, staticFacialAnimation: !on } } : a));
}
export const facialOn = (draft: WAsset[]): boolean | null => { const h = draft.find((a) => a.assetType.id === 79); return h ? h.meta?.staticFacialAnimation !== true : null; };

/** The list Save sends: every adjusted accessory re-clamped to its avatar-rules bounds (a stale or hand-typed value can never leave). */
export function savePlan(draft: WAsset[], rules: GridRules | null | undefined): WAsset[] {
  let out = draft;
  for (const a of draft) {
    if (!a.meta || !("position" in a.meta || "rotation" in a.meta || "scale" in a.meta) || !rules?.accessoryRefinementTypes?.includes(a.assetType.id)) continue;
    const w = withRefine(out, a.id, refineOf(a), rules);
    if ("assets" in w) out = w.assets;
  }
  return out;
}

/**
 * Roblox changed the avatar under the draft (an outfit or bundle card, the Body tab): keep the user's staged changes on top of the fresh list.
 * Items the draft took off stay off, items it added go on (Roblox's slot rules and limits apply again), adjusted meta is kept.
 */
export function rebase(oldBase: WAsset[], draft: WAsset[], fresh: WAsset[], rules?: Rules | null): WAsset[] {
  const was = new Set(oldBase.map((a) => a.id)), now = new Set(draft.map((a) => a.id));
  const removed = new Set([...was].filter((id) => !now.has(id)));
  const added = draft.filter((a) => !was.has(a.id) && !fresh.some((f) => f.id === a.id));
  const plan = buildPlan(fresh, added, removed, rules, gridCaps(rules));
  const metaOf = new Map(draft.filter((a) => was.has(a.id)).filter((a) => JSON.stringify(a.meta ?? null) !== JSON.stringify(oldBase.find((b) => b.id === a.id)?.meta ?? null)).map((a) => [a.id, a.meta]));
  return plan.assets.map((a) => (metaOf.has(a.id) ? { ...a, meta: metaOf.get(a.id) } : a));
}

// ── one refine value ─────────────────────────────────────────────────────────
export type Mode = "move" | "rotate" | "scale";
export type Axis = "X" | "Y" | "Z";
/** RoGold's gizmo snap steps (studs, degrees, scale factor). Shift while dragging switches snap. */
export const SNAP = { position: 0.05, rotation: 5, scale: 0.05 } as const;
export const snapTo = (v: number, step: number) => Math.round(Math.round(v / step) * step * 10000) / 10000;
export const isDefault = (r: Refine, k: keyof Refine) => (["X", "Y", "Z"] as const).every((a) => Math.abs(r[k][a] - REFINE_DEFAULT[k][a]) < 0.0005);
/** Uniform scale (Roblox renders one factor): all three axes, clamped to the tightest bounds. */
export function withScale(r: Refine, s: number, b: ReturnType<typeof refineBounds>): Refine {
  const lo = Math.max(b.scale.X[0], b.scale.Y[0], b.scale.Z[0]), hi = Math.min(b.scale.X[1], b.scale.Y[1], b.scale.Z[1]);
  const v = Math.round(Math.max(lo, Math.min(hi, Number.isFinite(s) ? s : 1)) * 1000) / 1000;
  return { ...r, scale: { X: v, Y: v, Z: v } };
}
/** One gizmo drag step from the value at drag start: move (studs), rotate (degrees) or scale (factor), snapped, clamped. */
export function applyGizmo(start: Refine, mode: Mode, axis: Axis, amount: number, snap: boolean, b: ReturnType<typeof refineBounds>): Refine {
  if (mode === "scale") { const s = start.scale.X * amount; return withScale(start, snap ? snapTo(s, SNAP.scale) : s, b); }
  const k = mode === "move" ? "position" : "rotation", step = mode === "move" ? SNAP.position : SNAP.rotation;
  const v = start[k][axis] + amount;
  return clampRefine({ ...start, [k]: { ...start[k], [axis]: snap ? snapTo(v, step) : v } }, b);
}

// ── preview matrices (4x4, column-major, like WebGL) ─────────────────────────
export type V3 = [number, number, number];
export type M4 = number[];
export const IDENT: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a: M4, b: M4): M4 {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
export const translate = (v: V3): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1];
const diag = (x: number, y: number, z: number): M4 => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export const apply = (m: M4, p: V3): V3 => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
/** Roblox Euler "YXZ" in degrees: R = Ry * Rx * Rz (rotate about Z first, then X, then Y). */
export function eulerYXZ(r: Vec): M4 {
  const [x, y, z] = [r.X, r.Y, r.Z].map((d) => (d * Math.PI) / 180);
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
export const ringSign = (pts: P2[]): 1 | -1 => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a < 0 ? -1 : 1; };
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

// ── 3D parts ─────────────────────────────────────────────────────────────────
const RIGID = new Set([...ACCESSORY_TYPES, 57, 58]);
/** Assets that are drawn as a "Handle" part in Roblox's 3D export. */
export const isHandleType = (t: number) => RIGID.has(t) || LAYERED_TYPES.includes(t);
/**
 * Which OBJ group shows which accessory (ASSUMED until a logged-in check: Roblox writes one `g Handle<n>` group per accessory, numbered in
 * the order the avatar definition lists them). Rigid accessories first; if the count matches rigid + layered, those too. No match: empty
 * (the editor then shows no live transform for that look and says so).
 */
export function mapParts(groups: string[], assets: WAsset[]): Map<number, string> {
  const num = (g: string) => Number(/(\d+)$/.exec(g)?.[1] ?? 0);
  const handles = groups.filter((g) => /^handle\d*$/i.test(g)).sort((a, b) => num(a) - num(b));
  const rigid = assets.filter((a) => RIGID.has(a.assetType.id)), both = assets.filter((a) => isHandleType(a.assetType.id));
  const pick = handles.length === rigid.length ? rigid : handles.length === both.length ? both : null;
  return new Map(pick ? pick.map((a, i) => [a.id, handles[i]]) : []);
}
/**
 * The worn list the 3D model is built from: the draft's items, but every adjustment as last SAVED (or none for new items). So moving a
 * slider never asks Roblox for a new model (the preview transforms the part instead); adding, removing or re-layering does.
 */
export function renderAssets(draft: WAsset[], base: WAsset[]): WAsset[] {
  const rest = (m: WAsset["meta"]) => { const o = { ...m }; for (const k of ["position", "rotation", "scale", "version"]) delete o[k]; return stableStringify(o); };
  return draft.map((a) => {
    if (!a.meta || !("position" in a.meta || "rotation" in a.meta || "scale" in a.meta)) return a;
    const was = base.find((x) => x.id === a.id);
    if (was && rest(was.meta) === rest(a.meta)) return was.meta === a.meta ? a : { ...a, meta: was.meta }; // only the adjustment differs: exactly the saved model
    const b = was?.meta, meta = { ...a.meta };
    for (const k of ["position", "rotation", "scale"] as const) { if (b?.[k] !== undefined) meta[k] = b[k]; else delete meta[k]; }
    return { ...a, meta };
  });
}

// ── Currently Wearing ────────────────────────────────────────────────────────
export type WornGroup = { key: "clothing" | "accessories" | "body" | "animations" | "other"; label: string; items: WAsset[] };
const CLOTHING = new Set([2, 11, 12, ...LAYERED_TYPES]);
const BODY = new Set([17, 18, 27, 28, 29, 30, 31, 76, 77, 79, 88, 89, 90]);
const ANIM = new Set([48, 49, 50, 51, 52, 53, 54, 55, 56, 61]);
export const kindOf = (t: number): WornGroup["key"] => (CLOTHING.has(t) ? "clothing" : RIGID.has(t) ? "accessories" : BODY.has(t) ? "body" : ANIM.has(t) ? "animations" : "other");
export function groupWorn(assets: WAsset[]): WornGroup[] {
  const label: Record<WornGroup["key"], string> = { clothing: "Clothing", accessories: "Accessories", body: "Body", animations: "Animations", other: "Other" };
  return (["clothing", "accessories", "body", "animations", "other"] as const).map((key) => ({ key, label: label[key], items: assets.filter((a) => kindOf(a.assetType.id) === key) })).filter((g) => g.items.length);
}

// ── Recently Equipped / Recently Added ───────────────────────────────────────
export type QuickItem = { id: number; name: string; typeId: number; typeName: string };
/** ASSUMED shape (Roblox avatar API v1 "recent-items"): {data:[{id,name,type:"Asset"|"Outfit",assetType:{id,name}}]}. Outfits are left out. */
export const RECENT_URL = "https://avatar.roblox.com/v1/recent-items/all/list";
export function parseRecent(raw: unknown): QuickItem[] {
  const rows = (raw as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(rows)) return [];
  const out: QuickItem[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const t = r?.assetType as { id?: unknown; name?: unknown } | undefined;
    if ((r?.type !== undefined && !/^asset$/i.test(String(r.type))) || !Number.isSafeInteger(r?.id) || (r.id as number) <= 0 || typeof t?.id !== "number") continue;
    out.push({ id: r.id as number, name: String(r.name ?? `#${r.id}`), typeId: t.id, typeName: String(t.name ?? "Item") });
  }
  return out;
}
/** Types listed under Recently Added (one avatar-inventory call, newest first). */
export const ADDED_TYPES = [8, 41, 42, 43, 44, 45, 46, 47, 57, 58, 2, 11, 12, ...LAYERED_TYPES, 17, 18, 79];
/** avatar-inventory, sortOption=recentAdded (shape seen live 2026-12-15 with one category; several categories ASSUMED). */
export function addedUrl(token?: string | null, types: number[] = ADDED_TYPES): string {
  const q = new URLSearchParams({ sortOption: "recentAdded", pageLimit: "50" });
  types.forEach((t, i) => { q.set(`itemCategories[${i}].ItemType`, "1"); q.set(`itemCategories[${i}].ItemSubType`, String(t)); });
  if (token) q.set("pageToken", token);
  return `https://avatar.roblox.com/v1/avatar-inventory?${q}`;
}
export function parseAdded(raw: unknown, typeName: (t: number) => string = () => "Item"): { items: QuickItem[]; next: string | null } {
  const o = raw as { avatarInventoryItems?: unknown[]; nextPageToken?: unknown } | null;
  const items: QuickItem[] = [];
  for (const r of (Array.isArray(o?.avatarInventoryItems) ? o!.avatarInventoryItems : []) as Record<string, unknown>[]) {
    const c = r?.itemCategory as { itemType?: unknown; itemSubType?: unknown } | undefined;
    if (c?.itemType !== 1 || typeof c.itemSubType !== "number" || !Number.isSafeInteger(r?.itemId) || (r.itemId as number) <= 0) continue;
    items.push({ id: r.itemId as number, name: String(r.itemName ?? `#${r.itemId}`), typeId: c.itemSubType, typeName: typeName(c.itemSubType) });
  }
  return { items, next: typeof o?.nextPageToken === "string" && o.nextPageToken ? o.nextPageToken : null };
}
export const QUICK_FILTERS: [string, string][] = [["all", "All items"], ["accessories", "Accessories"], ["clothing", "Clothing"], ["body", "Body"], ["animations", "Animations"]];
export function filterQuick(items: QuickItem[], q: string, filter: string): QuickItem[] {
  const s = q.trim().toLowerCase();
  return items.filter((i) => (filter === "all" || kindOf(i.typeId) === filter) && (!s || i.name.toLowerCase().includes(s) || String(i.id) === s));
}

// ── Roblox's tab row icons ───────────────────────────────────────────────────
const TAB_KEYS: [RegExp, string][] = [[/^recent/, "recent"], [/^(avatars?|characters?|outfits?|creations?)$/, "outfits"], [/^body/, "body"], [/^make ?up/, "makeup"], [/^cloth/, "clothing"],
  [/^special/, "special"], [/^access/, "accessories"], [/^anim/, "animations"], [/^emote/, "emotes"], [/^background/, "backgrounds"]];
/** Icon key for one of Roblox's editor tabs by its label ("Accessories" -> "accessories"), or null. */
export const tabIcon = (label: string): string | null => { const s = label.trim().toLowerCase(); return TAB_KEYS.find(([re]) => re.test(s))?.[1] ?? null; };
