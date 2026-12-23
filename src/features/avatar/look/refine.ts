// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (getRefinementBounds ~3675-3695, clamp ~5040-5160).
// Moving, turning and resizing one accessory, always inside the limits Roblox publishes.
import type { RefineBound, Rules, WAsset } from "./types";

export type Vec = { X: number; Y: number; Z: number };
export type Refine = { position: Vec; rotation: Vec; scale: Vec };
export const AXES = ["X", "Y", "Z"] as const;
export type Axis = (typeof AXES)[number];
const KINDS = ["position", "rotation", "scale"] as const;
type Kind = (typeof KINDS)[number];
export const AXIS_NAMES: Record<Kind, Record<Axis, string>> = { position: { X: "Left and right", Y: "Up and down", Z: "Forward and back" }, rotation: { X: "Tilt", Y: "Turn", Z: "Roll" }, scale: { X: "Width", Y: "Height", Z: "Depth" } };
/** Roblox counts these two the other way round from what the user sees. */
export const flip = (k: Kind, a: Axis): 1 | -1 => (k === "position" && a !== "Y" ? -1 : 1);
export type Bounds = Record<Kind, Record<Axis, [number, number]>>;
const all = (n: number): Vec => ({ X: n, Y: n, Z: n });
export const REFINE_DEFAULT: Refine = { position: all(0), rotation: all(0), scale: all(1) };
const FALLBACK: Record<Kind, [number, number]> = { position: [-0.25, 0.25], rotation: [-30, 30], scale: [0.8, 1.2] };

export const canRefine = (rules: Rules | null | undefined, typeId: number): boolean => !!rules?.accessoryRefinementTypes?.includes(typeId);
/** avatar-rules names the types without spaces ("FaceAccessory") and the axes "xPosition". */
export function refineBounds(rules: Rules | null | undefined, typeName: string): Bounds {
  const key = typeName.replace(/\s+/g, ""), lo = rules?.accessoryRefinementLowerBounds?.[key], hi = rules?.accessoryRefinementUpperBounds?.[key];
  const pick = (b: RefineBound | undefined, k: Kind, a: Axis, d: number) => { const v = b?.[k]?.[`${a.toLowerCase()}${k[0]!.toUpperCase()}${k.slice(1)}`]; return typeof v === "number" && Number.isFinite(v) ? v : d; };
  return Object.fromEntries(KINDS.map((k) => [k, Object.fromEntries(AXES.map((a) => [a, [pick(lo, k, a, FALLBACK[k][0]), pick(hi, k, a, FALLBACK[k][1])]]))])) as Bounds;
}
const each = (run: (k: Kind, a: Axis) => number): Refine => Object.fromEntries(KINDS.map((k) => [k, Object.fromEntries(AXES.map((a) => [a, run(k, a)]))])) as Refine;
export const refineOf = (item: WAsset): Refine => each((k, a) => { const v = (item.meta?.[k] as Partial<Vec> | undefined)?.[a]; return typeof v === "number" && Number.isFinite(v) ? v : REFINE_DEFAULT[k][a]; });
/** The limits of a slider, turned round where flip() says so. */
export const ends = (b: Bounds, k: Kind, a: Axis): readonly [number, number] => { const [lo, hi] = b[k][a]; return flip(k, a) > 0 ? [lo, hi] : [-hi, -lo]; };
export const clampRefine = (r: Refine, b: Bounds): Refine => each((k, a) => {
  const v = r[k][a], [lo, hi] = b[k][a];
  return Math.round(Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : REFINE_DEFAULT[k][a])) * 1000) / 1000;
});
/** What the user changed (`mine` against `was`, axis by axis) made on what is there `now`. The rest was maybe changed elsewhere and stays. */
export const mergeRefine = (was: Refine, mine: Refine, now: Refine): Refine => each((k, a) => (Math.abs(mine[k][a] - was[k][a]) > 0.0015 ? mine[k][a] : now[k][a]));
/** The worn list with this item adjusted, inside its limits. */
export function withRefine(assets: readonly WAsset[], id: number, r: Refine, rules: Rules | null | undefined): { assets: WAsset[] } | { error: string } {
  const a = assets.find((x) => x.id === id);
  if (!a) return { error: "That item is not worn any more." };
  if (!canRefine(rules, a.assetType.id)) return { error: `${a.assetType.name} items can't be adjusted.` };
  const meta = { ...a.meta, version: typeof a.meta?.version === "number" ? a.meta.version : 1, ...clampRefine(r, refineBounds(rules, a.assetType.name)) };
  return { assets: assets.map((x) => (x.id === id ? { ...x, meta } : x)) };
}
