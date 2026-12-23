// What would change if `target` were worn instead of `cur`, and how we say it.
import { COLOR_LABEL } from "./groups";
import { refineOf } from "./refine";
import { COLOR_KEYS, isObj, SCALE_KEYS, type AvatarType, type ColorKey, type Look, type ScaleKey, type WAsset } from "./types";

export type Diff = {
  added: WAsset[]; removed: WAsset[]; kept: WAsset[]; metaChanged: WAsset[];
  type: { from: AvatarType; to: AvatarType } | null;
  scales: { key: ScaleKey; from: number; to: number }[];
  colors: { key: ColorKey; from: string; to: string }[];
  noop: boolean;
};
/** As text, whatever the order of the keys. */
export const sorted = (v: unknown): string => JSON.stringify(v, (_k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

/** Layers: a higher order lies further out. The place each type starts at. The stored orders of 330 public avatars (2026-12-22) have these as the most common per type: hair 13 on 112 of 130, jacket 12,
 *  shirt 10, T-shirt 9, pants 6, shoes 5, lashes 1. Roblox refuses the whole list when one of these types comes without an order. */
export const LAYER_ORDER: Readonly<Record<number, number>> = { 76: 0, 77: 1, 70: 5, 71: 5, 66: 6, 69: 7, 72: 8, 64: 9, 65: 10, 68: 11, 67: 12, 41: 13, 88: 14, 89: 15, 90: 16 };
export const orderOf = (a: WAsset): number => { const o = a.meta?.["order"]; return typeof o === "number" && Number.isFinite(o) ? o : LAYER_ORDER[a.assetType.id] ?? 0; };

/** What an item's extras come to: one that is not said counts as its default, and the version is no part of the look. */
const extras = (a: WAsset): string => sorted({ ...Object.fromEntries(Object.entries(a.meta ?? {}).filter(([k, v]) => k !== "version" && v !== null && v !== false)), ...refineOf(a), order: orderOf(a), puffiness: a.meta?.["puffiness"] ?? 1 });
export const sameExtras = (a: WAsset, b: WAsset): boolean => extras(a) === extras(b);
/** `l` as a target that says everything: an item without extras has none, also when it had some before. */
export const whole = (l: Look): Look => ({ ...l, assets: l.assets.map((a) => (a.meta ? a : { ...a, meta: {} })) });

/** A side that does not say (null, or an item of `target` without its extras) claims no change. */
export function diffLooks(cur: Look, target: Look): Diff {
  const was = new Map(cur.assets.map((a) => [a.id, a])), will = new Set(target.assets.map((a) => a.id));
  const added = target.assets.filter((a) => !was.has(a.id)), kept = target.assets.filter((a) => was.has(a.id)), removed = cur.assets.filter((a) => !will.has(a.id));
  const metaChanged = kept.filter((a) => a.meta && !sameExtras(was.get(a.id)!, a));
  const type = cur.type && target.type && cur.type !== target.type ? { from: cur.type, to: target.type } : null;
  const cs = cur.scales, ts = target.scales, cc = cur.colors, tc = target.colors;
  const scales = cs && ts ? SCALE_KEYS.filter((k) => Math.abs(cs[k] - ts[k]) >= 0.005).map((key) => ({ key, from: cs[key], to: ts[key] })) : [];
  const colors = cc && tc ? COLOR_KEYS.filter((k) => cc[k] !== tc[k]).map((key) => ({ key, from: cc[key], to: tc[key] })) : [];
  return { added, removed, kept, metaChanged, type, scales, colors, noop: !(added.length || removed.length || metaChanged.length || type || scales.length || colors.length) };
}

const num = (n: number) => String(Math.round(n * 100) / 100);
/** Lines for a confirm. `verbs`: the same change read as wearing, saving or replacing. `withIds`: two items can have the same name. */
export function describeDiff(d: Diff, verbs = { add: "Put on", remove: "Take off" }, withIds = false): string[] {
  const id = (a: WAsset) => (withIds ? ` #${a.id}` : ""), names = (xs: readonly WAsset[]) => xs.map((a) => `${a.name}${id(a)} (${a.assetType.name})`).join(", ");
  if (d.noop) return ["Nothing would change."];
  const out: string[] = [];
  if (d.removed.length) out.push(`${verbs.remove} (${d.removed.length}): ${names(d.removed)}`);
  if (d.added.length) out.push(`${verbs.add} (${d.added.length}): ${names(d.added)}`);
  if (d.metaChanged.length) out.push(`Adjustments changed on (${d.metaChanged.length}): ${d.metaChanged.map((a) => a.name + id(a)).join(", ")}`);
  if (d.type) out.push(`Avatar type: ${d.type.from} to ${d.type.to}`);
  if (d.scales.length) out.push(`Body scales: ${d.scales.map((s) => `${s.key} ${num(s.from)} to ${num(s.to)}`).join(", ")}`);
  if (d.colors.length) out.push(`Body colors: ${d.colors.map((c) => `${COLOR_LABEL[c.key]} ${c.from} to ${c.to}`).join(", ")}`);
  return out;
}
