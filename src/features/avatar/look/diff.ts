// What would change if one look were worn instead of another, and that in words. People agree to these lines before anything is sent, and the
// same comparison says after a save whether Roblox took it: a difference missed here is a change nobody agreed to.
import { COLOR_LABEL, SCALE_LABEL } from "./groups";
import { refineOf } from "./refine";
import { COLOR_KEYS, isObj, SCALE_KEYS, type AvatarType, type ColorKey, type Look, type ScaleKey, type WAsset } from "./types";

export type Diff = {
  added: WAsset[]; removed: WAsset[]; kept: WAsset[]; metaChanged: WAsset[];
  type: { from: AvatarType; to: AvatarType } | null;
  scales: { key: ScaleKey; from: number; to: number }[];
  colors: { key: ColorKey; from: string; to: string }[];
  noop: boolean;
};

/** JSON that is the same whatever order the keys were in. For comparing only. */
export const sorted = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x) ?? "undefined";

/** Asset type to the layer it starts on; higher lies further out. Exactly the types Roblox refuses without an order: plan.ts relies on that.
 *  In 330 public avatars (2026-12-22) these were the most common ones for lashes, shoes, pants, T-shirt, shirt, jacket and hair. */
export const LAYER_ORDER: Readonly<Record<number, number>> = {
  76: 0, 77: 1, // eyebrows, eyelashes
  70: 5, 71: 5, 66: 6, 69: 7, 72: 8, // shoes, pants, shorts, dress or skirt
  64: 9, 65: 10, 68: 11, 67: 12, // T-shirt, shirt, sweater, jacket
  41: 13, 88: 14, 89: 15, 90: 16, // hair; face, lip and eye makeup
};
export function orderOf(a: WAsset): number {
  const own = a.meta?.order;
  return typeof own === "number" && Number.isFinite(own) ? own : LAYER_ORDER[a.assetType.id] ?? 0;
}

/** Everything people can see of the extras, with what is not said filled in. `version` can't be seen. */
function extras(a: WAsset): string {
  const { order, version, position, rotation, scale, ...rest } = a.meta ?? {};
  const said = Object.entries(rest).filter(([, v]) => v !== null && v !== undefined && v !== false);
  return sorted([orderOf(a), refineOf(a), { puffiness: 1, ...Object.fromEntries(said) }]);
}
export const sameExtras = (a: WAsset, b: WAsset): boolean => extras(a) === extras(b);

/** The same look as a target that says everything: without it, an item without extras means "does not say". */
export const whole = (l: Look): Look => ({ ...l, assets: l.assets.map((a) => (a.meta ? a : { ...a, meta: {} })) });

/** More than rounding (depth moves in half steps), less than one step of 0.01. */
const SCALE_NOISE = 0.006;
export function diffLooks(cur: Look, target: Look): Diff {
  const worn = new Map(cur.assets.map((a) => [a.id, a])), added: WAsset[] = [], kept: WAsset[] = [], metaChanged: WAsset[] = [];
  for (const a of target.assets) {
    const old = worn.get(a.id);
    (old ? kept : added).push(a);
    if (old && a.meta && !sameExtras(old, a)) metaChanged.push(a);
  }
  const stays = new Set(kept.map((a) => a.id)), removed = cur.assets.filter((a) => !stays.has(a.id));
  const { type: from, scales: s1, colors: c1 } = cur, { type: to, scales: s2, colors: c2 } = target, type = from && to && from !== to ? { from, to } : null;
  const scales = s1 && s2 ? SCALE_KEYS.map((key) => ({ key, from: s1[key], to: s2[key] })).filter((x) => Math.abs(x.from - x.to) > SCALE_NOISE) : [];
  const colors = c1 && c2 ? COLOR_KEYS.map((key) => ({ key, from: c1[key], to: c2[key] })).filter((x) => x.from !== x.to) : [];
  return { added, removed, kept, metaChanged, type, scales, colors, noop: !type && ![added, removed, metaChanged, scales, colors].some((l) => l.length) };
}

const TWO_DECIMALS = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
/** One line per kind of change. Every item is named: people agree to this list. withIds: for two changes that would read the same. */
export function describeDiff(d: Diff, verbs: { add: string; remove: string } = { add: "Put on", remove: "Take off" }, withIds = false): string[] {
  if (d.noop) return ["Nothing changes."];
  const items = (verb: string, l: WAsset[]) => l.length ? [`${verb} (${l.length}): ${l.map((a) => `${a.name}${withIds ? ` #${a.id}` : ""} (${a.assetType.name})`).join(", ")}`] : [];
  const parts = (what: string, l: { name: string; from: string; to: string }[]) => l.length ? [`${what}: ${l.map((x) => `${x.name} ${x.from} → ${x.to}`).join("; ")}`] : [];
  return [
    ...items(verbs.remove, d.removed), ...items(verbs.add, d.added), ...items("Layer, position or other adjustments changed", d.metaChanged),
    ...(d.type ? [`Avatar: ${d.type.from} → ${d.type.to}`] : []),
    ...parts("New sizes", d.scales.map(({ key, from, to }) => ({ name: SCALE_LABEL[key], from: TWO_DECIMALS.format(from), to: TWO_DECIMALS.format(to) }))),
    ...parts("New colors", d.colors.map(({ key, from, to }) => ({ name: COLOR_LABEL[key], from, to }))),
  ];
}
