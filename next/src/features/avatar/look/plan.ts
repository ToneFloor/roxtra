// Adapted from RoValra (GPL-3.0) content/features/avatar/advanced/assetLogic.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (equip toggle ~4399-4460).
// Roblox's wearing rules: what fits, what replaces what, and in which order layers lie. Lists in, lists out; nothing is sent from here.
import { describeDiff, diffLooks } from "./diff";
import type { Look, Rules, WAsset, WearableType } from "./types";

export const ACCESSORY_TYPES: readonly number[] = [8, 41, 42, 43, 44, 45, 46, 47];
export const LAYERED_TYPES: readonly number[] = [64, 65, 66, 67, 68, 69, 70, 71, 72];
export const isLayered = (t: number): boolean => LAYERED_TYPES.includes(t);
export const isAccessory = (t: number): boolean => ACCESSORY_TYPES.includes(t);
/** Stacks instead of replacing. */
export const isStackType = (t: number): boolean => isAccessory(t) || isLayered(t);
/** What Roblox's own editor allows in all. Its API documents no limit, so plans may go further: avatar.accessoryCap. */
export const MAX_ACCESSORIES = 10, MAX_LAYERED = 10, EDITOR_ACCESSORY_CAP = 10;
export const DEFAULT_ACCESSORY_CAP = 20, CAP_MIN = 1, CAP_MAX = 64;
export type Caps = { accessories: number; layered: number };
export const DEFAULT_CAPS: Caps = { accessories: MAX_ACCESSORIES, layered: MAX_LAYERED };
/** A whole number from 1 to 64; nonsense gives the default. */
export function clampCap(n: unknown): number {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) ? Math.max(CAP_MIN, Math.min(CAP_MAX, v)) : DEFAULT_ACCESSORY_CAP;
}
export const capsFrom = (cap: unknown): Caps => ({ accessories: clampCap(cap), layered: clampCap(cap) });
/** Roblox's own totals: its limits per type added up (3 hats + 7 single slots = 10). Within the total any mix is fine. */
export function gridCaps(rules?: Rules | null): Caps {
  const sum = (ids: readonly number[]) => (rules?.wearableAssetTypes ?? []).filter((t) => ids.includes(t.id)).reduce((n, t) => n + Math.max(0, t.maxNumber || 0), 0);
  return { accessories: sum(ACCESSORY_TYPES) || MAX_ACCESSORIES, layered: Math.min(sum(LAYERED_TYPES) || MAX_LAYERED, MAX_LAYERED) };
}
/** Where a new layer goes. These types must have an order, or Roblox refuses the list. */
export const LAYER_ORDER: Readonly<Record<number, number>> = { 76: 0, 77: 1, 70: 5, 71: 5, 66: 6, 69: 7, 72: 8, 64: 9, 65: 10, 68: 11, 67: 12, 41: 13, 88: 14, 89: 15, 90: 16 };
export const hasLayerOrder = (t: number): boolean => LAYER_ORDER[t] !== undefined;

export function countLimits(assets: readonly { assetType: { id: number } }[]): Caps {
  return { accessories: assets.filter((a) => isAccessory(a.assetType.id)).length, layered: assets.filter((a) => isLayered(a.assetType.id)).length };
}
const orderOf = (a: WAsset): number => (typeof a.meta?.order === "number" ? a.meta.order : LAYER_ORDER[a.assetType.id] ?? 0);
const setOrder = (a: WAsset, order: number): WAsset => ({ ...a, meta: { ...a.meta, order } });
const withOrder = (assets: readonly WAsset[]): WAsset[] => assets.map((a) => !hasLayerOrder(a.assetType.id) || typeof a.meta?.order === "number" ? a : setOrder(a, orderOf(a)));

export type AddError = "alreadyWearing" | "notWearable" | "accessoryLimit" | "layeredLimit";
export type AddResult = { assets: WAsset[]; replaced: WAsset[] } | { error: AddError };
/** One more item on top. Only types that take one (shirt, pants, head...) replace the worn one. */
export function addAsset(assets: readonly WAsset[], item: WAsset, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): AddResult {
  const type = item.assetType.id;
  if (assets.some((a) => a.id === item.id)) return { error: "alreadyWearing" };
  const wearable = rules?.wearableAssetTypes?.find((t) => t.id === type), have = countLimits(assets);
  if (rules?.wearableAssetTypes && !wearable?.maxNumber) return { error: "notWearable" };
  if (isLayered(type) && have.layered >= caps.layered) return { error: "layeredLimit" };
  if (isAccessory(type) && have.accessories >= caps.accessories) return { error: "accessoryLimit" };

  let list = withOrder(assets), replaced: WAsset[] = [];
  if (!isStackType(type)) {
    const same = list.filter((a) => a.assetType.id === type);
    replaced = same.slice(0, Math.max(0, same.length - (wearable?.maxNumber ?? 1) + 1));
    list = list.filter((a) => !replaced.includes(a));
  }
  let next: WAsset = { id: item.id, name: item.name, assetType: { id: type, name: item.assetType.name }, ...(item.currentVersionId ? { currentVersionId: item.currentVersionId } : {}), ...(item.meta ? { meta: item.meta } : {}) };
  const order = LAYER_ORDER[type];
  if (order !== undefined) {
    // the place is taken: that one and everything above it moves up one, as Roblox's editor does
    const ordered = (a: WAsset) => hasLayerOrder(a.assetType.id);
    if (list.some((a) => ordered(a) && orderOf(a) === order)) list = list.map((a) => ordered(a) && orderOf(a) >= order ? setOrder(a, orderOf(a) + 1) : a);
    next = setOrder(next, order);
  }
  return { assets: [next, ...list], replaced };
}
const addErrorText = (e: AddError, caps: Caps): string => ({
  alreadyWearing: "already worn", notWearable: "this type cannot be worn through the avatar API",
  accessoryLimit: `accessory limit reached (${caps.accessories})`, layeredLimit: `layered clothing limit reached (${caps.layered})`,
})[e];

export type Plan = {
  assets: WAsset[]; errors: string[]; replaced: WAsset[]; taken: WAsset[]; added: WAsset[]; limits: Caps;
  /** More of a type than Roblox's own editor lets you wear. */
  beyondEditor: { typeId: number; name: string; count: number; max: number }[];
};
export function editorOverflow(assets: readonly WAsset[], rules?: Rules | null): Plan["beyondEditor"] {
  return (rules?.wearableAssetTypes ?? []).map((t) => ({ typeId: t.id, name: t.name, count: assets.filter((a) => a.assetType.id === t.id).length, max: t.maxNumber })).filter((t) => t.count > t.max);
}
/** `current` without `remove`, then `add` one by one. What does not fit is left out and explained. */
export function buildPlan(current: readonly WAsset[], add: readonly WAsset[], remove: ReadonlySet<number>, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): Plan {
  let assets = withOrder(current.filter((a) => !remove.has(a.id)));
  const errors: string[] = [], replaced: WAsset[] = [], added: WAsset[] = [];
  for (const item of add) {
    const r = addAsset(assets, item, rules, caps);
    if ("error" in r) { errors.push(`${item.name}: ${addErrorText(r.error, caps)}`); continue; }
    assets = r.assets; replaced.push(...r.replaced); added.push(item);
  }
  return { assets, errors, replaced, added, taken: current.filter((a) => remove.has(a.id)), limits: countLimits(assets), beyondEditor: editorOverflow(assets, rules) };
}
export type DropVerdict = { ok: true } | { ok: false; reason: string };
/** Would `item` fit on the plan so far? For the drop zone while it is dragged. */
export function dropVerdict(cur: readonly WAsset[], planAdd: readonly WAsset[], remove: ReadonlySet<number>, item: WAsset, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): DropVerdict {
  if (planAdd.some((a) => a.id === item.id)) return { ok: false, reason: `${item.name} is already in your plan` };
  const r = addAsset(buildPlan(cur, planAdd, remove, rules, caps).assets, item, rules, caps);
  return "error" in r ? { ok: false, reason: `${item.name}: ${addErrorText(r.error, caps)}` } : { ok: true };
}

// ── one press on an item card ──
export type Toggle = { action: "add" | "remove"; assets: WAsset[]; replaced: WAsset[] } | { error: string };
export function toggleItem(worn: readonly WAsset[], item: WAsset, rules: Rules | null | undefined, caps: Caps = gridCaps(rules)): Toggle {
  if (worn.some((a) => a.id === item.id)) return { action: "remove", assets: buildPlan(worn, [], new Set([item.id]), rules, caps).assets, replaced: [] };
  const p = buildPlan(worn, [item], new Set(), rules, caps);
  return p.errors.length ? { error: p.errors.join(" ") } : { action: "add", assets: p.assets, replaced: p.replaced };
}
/** Several ids at once. */
export function addMany(worn: readonly WAsset[], items: readonly WAsset[], rules: Rules | null | undefined, caps: Caps = gridCaps(rules)): Pick<Plan, "assets" | "added" | "replaced" | "errors"> {
  const on = (i: WAsset) => worn.some((a) => a.id === i.id), p = buildPlan(worn, items.filter((i) => !on(i)), new Set(), rules, caps);
  return { assets: p.assets, added: p.added, replaced: p.replaced, errors: [...items.filter(on).map((i) => `${i.name}: already worn`), ...p.errors] };
}
const plural = (name: string, n: number) => {
  const s = name.toLowerCase();
  return n === 1 ? s : /[^aeiou]y$/.test(s) ? s.slice(0, -1) + "ies" : /(s|sh|ch|x)$/.test(s) ? s + "es" : s + "s";
};
/** "3 hats worn" */
export function wornText(assets: readonly WAsset[], typeId: number, rules?: Rules | null, fallback = "item"): string {
  const same = assets.filter((a) => a.assetType.id === typeId), name = rules?.wearableAssetTypes?.find((t) => t.id === typeId)?.name ?? same[0]?.assetType.name ?? fallback;
  return `${same.length} ${plural(name, same.length)} worn`;
}
export function toastText(t: Exclude<Toggle, { error: string }>, item: WAsset, rules?: Rules | null): string {
  const base = `${t.action === "add" ? "Added" : "Taken off"} — ${wornText(t.assets, item.assetType.id, rules, item.assetType.name)}`;
  return t.replaced.length ? `${base} (replaced ${t.replaced.map((r) => r.name).join(", ")})` : base;
}

// ── layers ──
/** Innermost first. */
export const layerSequence = (assets: readonly WAsset[]): WAsset[] => assets.filter((a) => isLayered(a.assetType.id)).sort((x, y) => orderOf(x) - orderOf(y));
export const layerOrders = (assets: readonly WAsset[]): Map<number, number> => new Map(layerSequence(assets).map((a) => [a.id, orderOf(a)]));
export const applyOrders = (assets: readonly WAsset[], orders: ReadonlyMap<number, number>): WAsset[] =>
  assets.map((a) => { const o = orders.get(a.id); return isLayered(a.assetType.id) && o !== undefined ? setOrder(a, o) : a; });
/** One step outward (drawn over the others) or inward; null at the end. Two layers never end on the same order, so the step always shows. */
export function moveLayered(assets: readonly WAsset[], id: number, dir: "out" | "in"): WAsset[] | null {
  const seq = layerSequence(assets), j = seq.findIndex((a) => a.id === id), k = j + (dir === "out" ? 1 : -1), a = seq[j], b = seq[k];
  if (!a || !b) return null;
  const base = seq.map(orderOf), orders = new Map<number, number>();
  seq[j] = b; seq[k] = a;
  let prev = -Infinity;
  seq.forEach((x, i) => orders.set(x.id, prev = Math.max(base[i] ?? 0, prev + 1)));
  return applyOrders(assets, orders);
}
/** Everything Roblox wants with a layer: order, puffiness, version. */
export const applyLayerMeta = (assets: readonly WAsset[]): WAsset[] => assets.map((a) => !isLayered(a.assetType.id) ? a
  : { ...a, meta: { ...a.meta, order: orderOf(a), puffiness: typeof a.meta?.puffiness === "number" ? a.meta.puffiness : 1, version: typeof a.meta?.version === "number" ? a.meta.version : 1 } });
export function moveLayer(assets: readonly WAsset[], id: number, dir: "out" | "in"): WAsset[] | null {
  const m = moveLayered(assets, id, dir);
  return m && applyLayerMeta(m);
}
/** Dragged: `id` to place `to` in `seq` (innermost first). */
export function placeLayer(assets: readonly WAsset[], seq: readonly number[], id: number, to: number): WAsset[] | null {
  let from = seq.indexOf(id), cur: WAsset[] | null = [...assets];
  if (from < 0 || to < 0 || to >= seq.length || to === from) return null;
  for (const step = to > from ? 1 : -1; cur && from !== to; from += step) cur = moveLayered(cur, id, step > 0 ? "out" : "in");
  return cur && applyLayerMeta(cur);
}

// ── item types, for pickers ──
/** avatar-rules as of 2026-12, until the live ones are here. */
export const FALLBACK_TYPES: WearableType[] = ([
  [2, "T-Shirt"], [8, "Hat", 3], [11, "Shirt"], [12, "Pants"], [19, "Gear"], [27, "Torso"], [28, "Right Arm"], [29, "Left Arm"], [30, "Left Leg"], [31, "Right Leg"],
  [41, "Hair Accessory"], [42, "Face Accessory"], [43, "Neck Accessory"], [44, "Shoulder Accessory"], [45, "Front Accessory"], [46, "Back Accessory"], [47, "Waist Accessory"],
  [48, "Climb Animation"], [50, "Fall Animation"], [51, "Idle Animation"], [52, "Jump Animation"], [53, "Run Animation"], [54, "Swim Animation"], [55, "Walk Animation"],
  [64, "T-Shirt Accessory"], [65, "Shirt Accessory"], [66, "Pants Accessory"], [67, "Jacket Accessory"], [68, "Sweater Accessory"], [69, "Shorts Accessory"],
  [70, "Left Shoe Accessory"], [71, "Right Shoe Accessory"], [72, "Dress Skirt Accessory"], [76, "Eyebrow Accessory"], [77, "Eyelash Accessory"], [78, "Mood Animation"],
  [79, "Dynamic Head"], [88, "Face Makeup", 6], [89, "Lip Makeup", 6], [90, "Eye Makeup", 6],
] as const).map(([id, name, maxNumber = 1]) => ({ id, name, maxNumber }));
export const TYPE_GROUPS: readonly (readonly [string, readonly number[]])[] = [
  ["Accessories", ACCESSORY_TYPES], ["Layered clothing", LAYERED_TYPES], ["Classic clothing", [2, 11, 12]],
  ["Head, face and body", [79, 76, 77, 27, 28, 29, 30, 31]], ["Makeup", [88, 89, 90]], ["Animations", [48, 50, 51, 52, 53, 54, 55, 78]],
];
export function typeChoices(rules?: Rules | null): { group: string; types: WearableType[] }[] {
  const all = (rules?.wearableAssetTypes?.length ? rules.wearableAssetTypes : FALLBACK_TYPES).filter((t) => t.maxNumber > 0);
  const out = TYPE_GROUPS.map(([group, ids]) => ({ group, types: ids.flatMap((id) => all.find((t) => t.id === id) ?? []) }));
  out.push({ group: "Other", types: all.filter((t) => !TYPE_GROUPS.some(([, ids]) => ids.includes(t.id))) });
  return out.filter((g) => g.types.length);
}

// ── Wear / Take off on an item page ──
export type WearTarget = { id: number; name: string; assetTypeId: number };
export const isWorn = (cur: Look, id: number): boolean => cur.assets.some((a) => a.id === id);
/** The worn list after wearing or taking off `t`, with the lines for a confirm, or the reason it can't be done. */
export function planWear(cur: Look, t: WearTarget, wear: boolean, rules: Rules | null, caps: Caps = DEFAULT_CAPS): { assets: WAsset[]; lines: string[] } | { error: string } {
  const item: WAsset = { id: t.id, name: t.name, assetType: { id: t.assetTypeId, name: rules?.wearableAssetTypes?.find((x) => x.id === t.assetTypeId)?.name ?? "Unknown" } };
  const plan = wear ? buildPlan(cur.assets, [item], new Set(), rules, caps) : buildPlan(cur.assets, [], new Set([t.id]), rules, caps);
  if (plan.errors.length) return { error: plan.errors.join(" ") };
  const diff = diffLooks(cur, { ...cur, assets: plan.assets });
  return diff.noop ? { error: wear ? "You are already wearing this item." : "You are not wearing this item." } : { assets: plan.assets, lines: describeDiff(diff) };
}
