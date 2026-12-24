// The place, turn and size of one worn accessory, always inside the limits Roblox publishes. Saved numbers keep Roblox's signs.
import { clamp } from "../editor/engine/math";
import type { Rules, WAsset } from "./types";

export const AXES = ["X", "Y", "Z"] as const;
export type Axis = (typeof AXES)[number];
export type Vec = Record<Axis, number>;
export type Refine = { position: Vec; rotation: Vec; scale: Vec };
type Kind = keyof Refine;
/** Lowest first. */
export type Bounds = Record<Kind, Record<Axis, [number, number]>>;

export const AXIS_NAMES: Readonly<Record<Kind, Readonly<Record<Axis, string>>>> = {
  position: { X: "Left and right", Y: "Up and down", Z: "Forward and back" },
  rotation: { X: "Tilt", Y: "Turn", Z: "Roll" },
  scale: { X: "Wider", Y: "Taller", Z: "Deeper" },
};
/** An untouched item. Frozen: copy it to change it. */
export const REFINE_DEFAULT: Readonly<Record<Kind, Readonly<Vec>>> = Object.freeze({
  position: Object.freeze({ X: 0, Y: 0, Z: 0 }), rotation: Object.freeze({ X: 0, Y: 0, Z: 0 }), scale: Object.freeze({ X: 1, Y: 1, Z: 1 }),
});
/** What Roblox published on 2026-12-19, for a number its answer lacks. */
const RANGE: Readonly<Record<Kind, readonly [number, number]>> = { position: [-0.25, 0.25], rotation: [-30, 30], scale: [0.8, 1.2] };

const vec = <T>(f: (a: Axis) => T): Record<Axis, T> => ({ X: f("X"), Y: f("Y"), Z: f("Z") });
const kinds = <T>(f: (k: Kind, a: Axis) => T): Record<Kind, Record<Axis, T>> => ({ position: vec((a) => f("position", a)), rotation: vec((a) => f("rotation", a)), scale: vec((a) => f("scale", a)) });
const finite = (v: unknown, or: number): number => Number.isFinite(v) ? Number(v) : or; // isFinite is false for whatever is no number
/** One number out of what Roblox sent or saved; the holder may be missing. */
const pick = (from: unknown, field: string, or: number): number => finite((from as Record<string, unknown> | null | undefined)?.[field], or);
/** To thousandths. + 0: never -0. */
const tidy = (v: number, round = Math.round): number => round(v * 1000) / 1000 + 0;

/** The avatar looks at the user: its right is the left of the screen, its back is away from the user. */
export const flip = (kind: Kind, axis: Axis): 1 | -1 => kind === "position" && axis !== "Y" ? -1 : 1;
export const canRefine = (rules: Rules | null | undefined, typeId: number): boolean => rules?.accessoryRefinementTypes?.includes(typeId) ?? false;

export function refineBounds(rules: Rules | null | undefined, typeName: string): Bounds {
  const type = typeName.split(/\s+/).join("");
  return kinds((k, a) => {
    const [lo, hi] = RANGE[k], half = k === "rotation" && a === "X" && /^(Front|Back)Accessory$/.test(type); // these two turn less far
    const field = a.toLowerCase() + k[0]!.toUpperCase() + k.slice(1);
    const x = pick(rules?.accessoryRefinementLowerBounds?.[type]?.[k], field, half ? -15 : lo), y = pick(rules?.accessoryRefinementUpperBounds?.[type]?.[k], field, hi);
    return x <= y ? [x, y] : [y, x];
  });
}
/** A slider's two ends, as the user counts. */
export function ends(bounds: Bounds, kind: Kind, axis: Axis): [number, number] {
  const [lo, hi] = bounds[kind][axis];
  return flip(kind, axis) === 1 ? [lo, hi] : [0 - hi, 0 - lo];
}

/** As saved, neither rounded nor limited: looks are compared with it. */
export const refineOf = (item: WAsset): Refine => kinds((k, a) => pick(item.meta?.[k], a, REFINE_DEFAULT[k][a]));

export const clampRefine = (refine: Refine, bounds: Bounds): Refine => kinds((k, a) => {
  const [lo, hi] = bounds[k][a];
  // The limits are rounded inwards, or rounding could step over one. 1e-3: a limit like 0.800000012 is 0.8.
  return clamp(tidy(finite(refine[k][a], REFINE_DEFAULT[k][a])), tidy(lo, (v) => Math.ceil(v - 1e-3)), tidy(hi, (v) => Math.floor(v + 1e-3)));
});

/** What the user changed wins, the rest is as it is now. Both rounded: `mine` was already, and that alone is no change. */
export const mergeRefine = (was: Refine, mine: Refine, now: Refine): Refine => kinds((k, a) => (tidy(mine[k][a]) === tidy(was[k][a]) ? now : mine)[k][a]);

export function withRefine(assets: readonly WAsset[], id: number, refine: Refine, rules: Rules | null | undefined): { assets: WAsset[] } | { error: string } {
  const at = assets.findIndex((worn) => worn.id === id), item = assets[at];
  if (!item) return { error: "This item is not on your avatar now." };
  if (!rules?.accessoryRefinementTypes) return { error: "Roblox's limits for moving items are not loaded, so nothing was changed." };
  const { id: typeId, name } = item.assetType;
  if (!canRefine(rules, typeId)) return { error: `Roblox lets nobody adjust this type: ${name}.` };
  const meta = { ...item.meta, ...clampRefine(refine, refineBounds(rules, name)), version: finite(item.meta?.["version"], 1) };
  return { assets: [...assets.slice(0, at), { ...item, meta }, ...assets.slice(at + 1)] };
}
