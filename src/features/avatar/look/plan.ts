// Roblox's wearing rules: what fits, what replaces what, and which layer lies over which. Lists go in, new lists come out; no list that came in is changed.
import { describeDiff, diffLooks } from "./diff";
import type { Look, Rules, WAsset, WearableType } from "./types";

type Typed = { readonly assetType: { readonly id: number } };

// ── kinds and limits ──
export const ACCESSORY_TYPES: readonly number[] = [8, 41, 42, 43, 44, 45, 46, 47], LAYERED_TYPES: readonly number[] = [64, 65, 66, 67, 68, 69, 70, 71, 72];
export const isAccessory = (t: number): boolean => ACCESSORY_TYPES.includes(t);
export const isLayered = (t: number): boolean => LAYERED_TYPES.includes(t);
/** These come on top of what is worn. Every other type replaces. */
export const isStackType = (t: number): boolean => isAccessory(t) || isLayered(t);

export const MAX_ACCESSORIES = 10, MAX_LAYERED = 10, EDITOR_ACCESSORY_CAP = 10;
/** The same numbers as the setting avatar.accessoryCap. */
export const DEFAULT_ACCESSORY_CAP = 20, CAP_MIN = 1, CAP_MAX = 64;
export type Caps = { accessories: number; layered: number };
export const DEFAULT_CAPS: Caps = { accessories: MAX_ACCESSORIES, layered: MAX_LAYERED };
export const clampCap = (n: unknown): number => (typeof n === "number" && !Number.isNaN(n) ? Math.min(CAP_MAX, Math.max(CAP_MIN, Math.floor(n))) : DEFAULT_ACCESSORY_CAP);
export const capsFrom = (cap: unknown): Caps => ({ accessories: clampCap(cap), layered: clampCap(cap) });

/** null: the rules are not here (yet). */
const known = (rules?: Rules | null): readonly WearableType[] | null => (rules?.wearableAssetTypes?.length ? rules.wearableAssetTypes : null);
const ruleFor = (rules: Rules | null | undefined, type: number) => known(rules)?.find((t) => t.id === type);
/** Roblox's own totals: its limits per type added up. Within them any mix is fine. */
export function gridCaps(rules?: Rules | null): Caps {
  const sum = (is: (t: number) => boolean) => (known(rules) ?? []).reduce((n, t) => n + (is(t.id) ? Math.max(0, t.maxNumber || 0) : 0), 0);
  return { accessories: sum(isAccessory) || MAX_ACCESSORIES, layered: Math.min(MAX_LAYERED, sum(isLayered) || MAX_LAYERED) };
}
const how = (assets: readonly Typed[], is: (t: number) => boolean) => assets.filter((a) => is(a.assetType.id)).length;
export const countLimits = (assets: readonly { assetType: { id: number } }[]): Caps => ({ accessories: how(assets, isAccessory), layered: how(assets, isLayered) });

// ── layers: a higher order lies further out ──
/** The place each type starts at. The stored orders of 330 public avatars (2026-12-22) have these as the most common per type: hair 13 on 112 of 130, jacket 12, shirt 10,
 *  T-shirt 9, pants 6, shoes 5, lashes 1. Roblox refuses the whole list when one of these types comes without an order. */
export const LAYER_ORDER: Readonly<Record<number, number>> = { 76: 0, 77: 1, 70: 5, 71: 5, 66: 6, 69: 7, 72: 8, 64: 9, 65: 10, 68: 11, 67: 12, 41: 13, 88: 14, 89: 15, 90: 16 };
export const hasLayerOrder = (t: number): boolean => LAYER_ORDER[t] !== undefined;
const orderOf = (a: WAsset): number => { const o = a.meta?.["order"]; return typeof o === "number" && Number.isFinite(o) ? o : LAYER_ORDER[a.assetType.id] ?? 0; };
const withOrder = (a: WAsset, order: number): WAsset => (a.meta?.["order"] === order ? a : { ...a, meta: { ...a.meta, order } });

/** Every type that needs an order has one: also what Roblox handed out without. */
const ordered = (assets: readonly WAsset[]): WAsset[] => assets.map((a) => (hasLayerOrder(a.assetType.id) ? withOrder(a, orderOf(a)) : a));

/** Layered clothes only, innermost first. Hair and makeup have an order too, but are no layers. */
export const layerSequence = (assets: readonly WAsset[]): WAsset[] => assets.filter((a) => isLayered(a.assetType.id)).sort((a, b) => orderOf(a) - orderOf(b));
export const layerOrders = (assets: readonly WAsset[]): Map<number, number> => new Map(layerSequence(assets).map((a) => [a.id, orderOf(a)]));
export const applyOrders = (assets: readonly WAsset[], orders: ReadonlyMap<number, number>): WAsset[] =>
  assets.map((a) => { const o = orders.get(a.id); return o !== undefined && isLayered(a.assetType.id) ? withOrder(a, o) : a; });

/** Along the list, whoever is not beyond the one before goes one step past it, and past every number in `taken`. */
function rising(orders: readonly number[], taken: ReadonlySet<number> = new Set(), step: 1 | -1 = 1): number[] {
  let last = -step * Infinity;
  return orders.map((o) => { let n = (o - last) * step > 0 ? o : last + step; while (taken.has(n)) n += step; return (last = n); });
}
/** Numbers without doubles, each as near to its own as it gets, and none that hair or makeup has. */
function apart(orders: readonly number[], taken: ReadonlySet<number>): number[] {
  // inwards first: outwards, a jacket would soon lie over the hair
  const inward = rising([...orders].reverse(), taken, -1).reverse();
  return (inward[0] ?? 0) >= Math.min(0, orders[0] ?? 0) ? inward : rising(orders, taken);
}
export function moveLayered(assets: readonly WAsset[], id: number, dir: "out" | "in"): WAsset[] | null {
  const seq = layerSequence(assets), from = seq.findIndex((a) => a.id === id), me = seq[from], other = seq[from + (dir === "out" ? 1 : -1)];
  if (!me || !other) return null;
  const orders = apart(seq.map(orderOf), new Set(assets.filter((a) => hasLayerOrder(a.assetType.id) && !isLayered(a.assetType.id)).map(orderOf)));
  const next = seq.map((a) => (a === me ? other : a === other ? me : a));
  return applyOrders(assets, new Map(next.map((a, i) => [a.id, orders[i]!])));
}
/** Ready to send: every layer says all that Roblox wants to know. */
export const applyLayerMeta = (assets: readonly WAsset[]): WAsset[] => ordered(assets).map((a) =>
  isLayered(a.assetType.id) ? { ...a, meta: { ...a.meta, order: orderOf(a), puffiness: a.meta?.["puffiness"] ?? 1, version: a.meta?.["version"] ?? 1 } } : a);
export function moveLayer(assets: readonly WAsset[], id: number, dir: "out" | "in"): WAsset[] | null {
  const moved = moveLayered(assets, id, dir);
  return moved && applyLayerMeta(moved);
}
export function placeLayer(assets: readonly WAsset[], seq: readonly number[], id: number, to: number): WAsset[] | null {
  const from = seq.indexOf(id);
  if (from < 0 || seq[to] === undefined || to === from) return null;
  let now: WAsset[] | null = [...assets];
  for (let i = Math.abs(to - from); now && i > 0; i--) now = moveLayered(now, id, to > from ? "out" : "in");
  return now && applyLayerMeta(now);
}

// ── adding ──
export type AddError = "worn" | "type" | "accessories" | "layers";
export type AddResult = { assets: WAsset[]; replaced: WAsset[] } | { error: AddError };

export function addAsset(assets: readonly WAsset[], item: WAsset, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): AddResult {
  const { id, name, assetType, currentVersionId, meta } = item, type = assetType.id, rule = ruleFor(rules, type), n = countLimits(assets);
  if (assets.some((a) => a.id === id)) return { error: "worn" };
  if (known(rules) && !(rule && rule.maxNumber > 0)) return { error: "type" };
  if (isAccessory(type) && n.accessories >= caps.accessories) return { error: "accessories" };
  if (isLayered(type) && n.layered >= caps.layered) return { error: "layers" };
  // new ones come first in the list, so the last ones are worn the longest: those go
  const replaced = isStackType(type) ? [] : assets.filter((a) => a.assetType.id === type).slice((rule?.maxNumber ?? 1) - 1), place = LAYER_ORDER[type];
  const mine: WAsset = { id, name, assetType: { ...assetType }, ...(currentVersionId === undefined ? {} : { currentVersionId }), ...(meta ? { meta } : {}) };
  const list = ordered([place === undefined ? mine : withOrder(mine, place), ...assets.filter((a) => !replaced.includes(a))]);
  if (place === undefined) return { assets: list, replaced };
  // the sort keeps the list's order among equals, so the new one lies inside those with its number
  const layers = list.filter((a) => hasLayerOrder(a.assetType.id)).sort((a, b) => orderOf(a) - orderOf(b)), orders = rising(layers.map(orderOf));
  return { assets: list.map((a) => { const i = layers.indexOf(a); return i < 0 ? a : withOrder(a, orders[i]!); }), replaced };
}
const reason = (item: WAsset, e: AddError, caps: Caps): string => `${item.name}: ${{
  worn: "already worn", type: "this type cannot be worn through the avatar API",
  accessories: `accessory limit reached (${caps.accessories})`, layers: `layered clothing limit reached (${caps.layered})` }[e]}`;

// ── a plan ──
/** `replaced`: everything that had to make room. `added`: what is on at the end. */
export type Plan = { assets: WAsset[]; errors: string[]; replaced: WAsset[]; taken: WAsset[]; added: WAsset[]; limits: Caps; beyondEditor: { typeId: number; name: string; count: number; max: number }[] };

/** A warning, not a refusal: Roblox's editor would not let you do this, its API does. */
export const editorOverflow = (assets: readonly WAsset[], rules?: Rules | null): Plan["beyondEditor"] => [...new Set(assets.map((a) => a.assetType.id))].flatMap((typeId) => {
  const rule = ruleFor(rules, typeId), count = how(assets, (t) => t === typeId);
  return rule && count > rule.maxNumber ? [{ typeId, name: rule.name, count, max: rule.maxNumber }] : [];
});
export function buildPlan(current: readonly WAsset[], add: readonly WAsset[], remove: ReadonlySet<number>, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): Plan {
  let assets = ordered(current.filter((a) => !remove.has(a.id)));
  const errors: string[] = [], replaced: WAsset[] = [], put: number[] = [];
  for (const item of add) {
    const r = addAsset(assets, item, rules, caps);
    if ("error" in r) { errors.push(reason(item, r.error, caps)); continue; }
    assets = r.assets; replaced.push(...r.replaced); put.push(item.id);
  }
  return { assets, errors, replaced, taken: current.filter((a) => remove.has(a.id)), added: put.flatMap((id) => assets.find((a) => a.id === id) ?? []), limits: countLimits(assets), beyondEditor: editorOverflow(assets, rules) };
}
export type DropVerdict = { ok: true } | { ok: false; reason: string };
export function dropVerdict(cur: readonly WAsset[], planAdd: readonly WAsset[], remove: ReadonlySet<number>, item: WAsset, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): DropVerdict {
  if (planAdd.some((a) => a.id === item.id)) return { ok: false, reason: `${item.name} is already in your plan` };
  const r = addAsset(buildPlan(cur, planAdd, remove, rules, caps).assets, item, rules, caps);
  return "error" in r ? { ok: false, reason: reason(item, r.error, caps) } : { ok: true };
}

// ── one press on a card ──
export type Toggle = { action: "add" | "remove"; assets: WAsset[]; replaced: WAsset[] } | { error: string };
export function toggleItem(worn: readonly WAsset[], item: WAsset, rules: Rules | null | undefined, caps: Caps = gridCaps(rules)): Toggle {
  if (worn.some((a) => a.id === item.id)) return { action: "remove", assets: ordered(worn.filter((a) => a.id !== item.id)), replaced: [] };
  const r = addAsset(worn, item, rules, caps);
  return "error" in r ? { error: reason(item, r.error, caps) } : { action: "add", ...r };
}
export function addMany(worn: readonly WAsset[], items: readonly WAsset[], rules: Rules | null | undefined, caps: Caps = gridCaps(rules)): Pick<Plan, "assets" | "added" | "replaced" | "errors"> {
  const on = new Set(worn.map((a) => a.id)), { assets, added, replaced, errors } = buildPlan(worn, items.filter((i) => !on.has(i.id)), new Set(), rules, caps);
  return { assets, added, replaced, errors: [...items.filter((i) => on.has(i.id)).map((i) => reason(i, "worn", caps)), ...errors] };
}
const plural = (w: string): string => (/(pants|shorts|makeup)$/.test(w) ? w : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(s|sh|ch|x)$/.test(w) ? `${w}es` : `${w}s`);
export function wornText(assets: readonly WAsset[], typeId: number, rules?: Rules | null, fallback = "item"): string {
  const n = how(assets, (t) => t === typeId), name = (ruleFor(rules, typeId)?.name || assets.find((a) => a.assetType.id === typeId)?.assetType.name || fallback).toLowerCase();
  return `${n} ${n === 1 ? name : plural(name)} worn`;
}
export const toastText = (t: Exclude<Toggle, { error: string }>, item: WAsset, rules?: Rules | null): string =>
  `${t.action === "add" ? "Added" : "Taken off"} — ${wornText(t.assets, item.assetType.id, rules, item.assetType.name || undefined)}${t.replaced.length ? ` (replaced ${t.replaced.map((a) => a.name).join(", ")})` : ""}`;

// ── type lists ──
const type = (id: number, name: string, maxNumber = 1): WearableType => ({ id, name, maxNumber });
/** Until the live rules are here. December 2026. */
export const FALLBACK_TYPES: WearableType[] = [
  type(2, "T-Shirt"), type(8, "Hat", 3), type(11, "Shirt"), type(12, "Pants"), type(19, "Gear"), type(27, "Torso"), type(28, "Right Arm"), type(29, "Left Arm"), type(30, "Left Leg"), type(31, "Right Leg"),
  type(41, "Hair Accessory"), type(42, "Face Accessory"), type(43, "Neck Accessory"), type(44, "Shoulder Accessory"), type(45, "Front Accessory"), type(46, "Back Accessory"), type(47, "Waist Accessory"),
  type(48, "Climb Animation"), type(50, "Fall Animation"), type(51, "Idle Animation"), type(52, "Jump Animation"), type(53, "Run Animation"), type(54, "Swim Animation"), type(55, "Walk Animation"),
  type(64, "T-Shirt Accessory"), type(65, "Shirt Accessory"), type(66, "Pants Accessory"), type(67, "Jacket Accessory"), type(68, "Sweater Accessory"), type(69, "Shorts Accessory"), type(70, "Left Shoe Accessory"), type(71, "Right Shoe Accessory"), type(72, "Dress Skirt Accessory"),
  type(76, "Eyebrow Accessory"), type(77, "Eyelash Accessory"), type(78, "Mood Animation"), type(79, "Dynamic Head"), type(88, "Face Makeup", 6), type(89, "Lip Makeup", 6), type(90, "Eye Makeup", 6),
];
export const TYPE_GROUPS: readonly (readonly [string, readonly number[]])[] = [
  ["Accessories", ACCESSORY_TYPES], ["Layered clothing", LAYERED_TYPES], ["Classic clothing", [2, 11, 12]], ["Head, face and body", [79, 76, 77, 27, 28, 29, 30, 31]], ["Makeup", [88, 89, 90]], ["Animations", [48, 50, 51, 52, 53, 54, 55, 78]],
];
export function typeChoices(rules?: Rules | null): { group: string; types: WearableType[] }[] {
  const all = (known(rules) ?? FALLBACK_TYPES).filter((t) => t.maxNumber > 0), listed = new Set(TYPE_GROUPS.flatMap(([, ids]) => ids));
  return [...TYPE_GROUPS.map(([group, ids]) => ({ group, types: ids.flatMap((id) => all.find((t) => t.id === id) ?? []) })), { group: "Other", types: all.filter((t) => !listed.has(t.id)) }].filter((g) => g.types.length);
}

// ── item pages ──
export type WearTarget = { id: number; name: string; assetTypeId: number };
export const isWorn = (cur: Look, id: number): boolean => cur.assets.some((a) => a.id === id);
export function planWear(cur: Look, t: WearTarget, wear: boolean, rules: Rules | null, caps: Caps = DEFAULT_CAPS): { assets: WAsset[]; lines: string[] } | { error: string } {
  if (isWorn(cur, t.id) === wear) return { error: `${t.name} is ${wear ? "already" : "not"} on.` };
  const item: WAsset = { id: t.id, name: t.name, assetType: { id: t.assetTypeId, name: ruleFor(rules, t.assetTypeId)?.name ?? "Unknown" } };
  const { assets, errors } = buildPlan(cur.assets, wear ? [item] : [], new Set(wear ? [] : [t.id]), rules, caps);
  return errors.length ? { error: errors.join(" ") } : { assets, lines: describeDiff(diffLooks(cur, { ...cur, assets })) };
}
