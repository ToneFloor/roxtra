// What goes together on an avatar: limits, swaps, and the order of the layers. Every function builds new lists and leaves its arguments as they were.
import { many } from "../../../core/format";
import { describeDiff, diffLooks, LAYER_ORDER, orderOf } from "./diff";
import type { Look, Rules, WAsset, WearableType } from "./types";

type MaybeRules = Rules | null | undefined;
type Typed = { assetType: { id: number } };

// ── kinds and totals ──
export const ACCESSORY_TYPES: readonly number[] = [8, 41, 42, 43, 44, 45, 46, 47];
export const LAYERED_TYPES: readonly number[] = [64, 65, 66, 67, 68, 69, 70, 71, 72];
export const isAccessory = (type: number): boolean => ACCESSORY_TYPES.includes(type);
export const isLayered = (type: number): boolean => LAYERED_TYPES.includes(type);
/** These stack. Every other type has places of its own and replaces. */
export const isStackType = (type: number): boolean => isAccessory(type) || isLayered(type);

export const MAX_ACCESSORIES = 10, MAX_LAYERED = 10, EDITOR_ACCESSORY_CAP = 10;
export type Caps = { accessories: number; layered: number };
export const DEFAULT_CAPS: Readonly<Caps> = { accessories: MAX_ACCESSORIES, layered: MAX_LAYERED };
/** Default and range of the setting avatar.accessoryCap. */
export const DEFAULT_ACCESSORY_CAP = 20, CAP_MIN = 1, CAP_MAX = 64;
export const clampCap = (n: unknown): number => typeof n !== "number" || Number.isNaN(n) ? DEFAULT_ACCESSORY_CAP : Math.min(CAP_MAX, Math.max(CAP_MIN, Math.floor(n)));
export function capsFrom(cap: unknown): Caps { const n = clampCap(cap); return { accessories: n, layered: n }; }

const has = (list: readonly { id: number }[], id: number): boolean => list.some((a) => a.id === id);
const countOf = (assets: readonly WAsset[], type: number): number => assets.filter((a) => a.assetType.id === type).length;
/** Empty: not known (yet). merge.ts hands in raw answers, so the list may be anything. */
const kindsOf = (rules: MaybeRules): WearableType[] => {
  const list: unknown = rules?.wearableAssetTypes;
  return Array.isArray(list) ? list.filter((t) => typeof t?.id === "number") : [];
};
const limitOf = (kind?: WearableType): number => typeof kind?.maxNumber === "number" && kind.maxNumber > 0 ? kind.maxNumber : 0;
/** Roblox's own totals: the limits of a group's types added up, so any mix within the total is fine. */
export function gridCaps(rules?: Rules | null): Caps {
  const sum = (group: (type: number) => boolean) => kindsOf(rules).reduce((n, t) => n + (group(t.id) ? limitOf(t) : 0), 0);
  return { accessories: sum(isAccessory) || MAX_ACCESSORIES, layered: Math.min(sum(isLayered) || MAX_LAYERED, MAX_LAYERED) };
}
export const countLimits = (assets: readonly Typed[]): Caps => ({ accessories: assets.filter((a) => isAccessory(a.assetType.id)).length, layered: assets.filter((a) => isLayered(a.assetType.id)).length });

// ── layers ──
export const hasLayerOrder = (type: number): boolean => LAYER_ORDER[type] !== undefined;
const needsOrder = (a: WAsset): boolean => hasLayerOrder(a.assetType.id);
const inOrder = (assets: readonly WAsset[]): WAsset[] => [...assets].sort((a, b) => orderOf(a) - orderOf(b));
const setOrder = (a: WAsset, order: number | undefined): WAsset => order === undefined || a.meta?.order === order ? a : { ...a, meta: { ...a.meta, order } };
/** Roblox refuses the whole list when one order is missing. */
const withOrders = (assets: readonly WAsset[]): WAsset[] => assets.map((a) => needsOrder(a) ? setOrder(a, orderOf(a)) : a);

/** The layered clothes, innermost first. */
export const layerSequence = (assets: readonly WAsset[]): WAsset[] => inOrder(assets.filter((a) => isLayered(a.assetType.id)));
export function layerOrders(assets: readonly WAsset[]): Map<number, number> {
  const orders = new Map<number, number>();
  for (const cloth of layerSequence(assets)) orders.set(cloth.id, orderOf(cloth));
  return orders;
}
export const applyOrders = (assets: readonly WAsset[], orders: ReadonlyMap<number, number>): WAsset[] => assets.map((a) => isLayered(a.assetType.id) ? setOrder(a, orders.get(a.id)) : a);
/** Ready to send. */
export const applyLayerMeta = (assets: readonly WAsset[]): WAsset[] => withOrders(assets).map((a) => isLayered(a.assetType.id) ? { ...a, meta: { ...a.meta, puffiness: a.meta?.puffiness ?? 1, version: a.meta?.version ?? 1 } } : a);

/** Moves outward what lies on the same number, as little as possible. With `from`, only what is in the way of a new item at that number. */
function pushOut(assets: readonly WAsset[], from?: number): WAsset[] {
  const moved = new Map<number, number>();
  let last = from ?? -Infinity;
  for (const a of inOrder(assets.filter(needsOrder))) {
    const at = orderOf(a);
    if (from !== undefined && at < from) continue;
    if (at <= last) moved.set(a.id, ++last);
    else if (from !== undefined) break;
    else last = at;
  }
  return withOrders(assets).map((a) => setOrder(a, moved.get(a.id)));
}
export const noTies = (list: readonly WAsset[]): WAsset[] => pushOut(list);

/** The numbers of the layered clothes, innermost first and all different, none of the new ones that of a worn hair, brow, lash or makeup item. */
function cleanNumbers(assets: readonly WAsset[]): number[] {
  const old = layerSequence(assets).map(orderOf), taken = new Set(assets.filter((a) => needsOrder(a) && !isLayered(a.assetType.id)).map(orderOf));
  const spread = (list: number[], step: 1 | -1) => {
    let last = -step * Infinity;
    return list.map((n) => {
      if ((n - last) * step <= 0) { n = last + step; while (taken.has(n)) n += step; }
      return last = n;
    });
  };
  const inward = spread([...old].reverse(), -1).reverse(); // outward, a jacket soon lies over the hair
  return inward.length && inward[0]! < Math.min(0, old[0]!) ? spread(old, 1) : inward;
}
/** The layered clothes in the sequence of `ids`, on the numbers they have now. What `ids` doesn't name keeps its place. */
function reseat(assets: readonly WAsset[], ids: readonly number[]): WAsset[] {
  const now = layerSequence(assets).map((a) => a.id), queue = ids.filter((id) => now.includes(id)), numbers = cleanNumbers(assets);
  const next = now.map((id) => ids.includes(id) ? queue.shift()! : id);
  return applyOrders(assets, new Map(next.map((id, i) => [id, numbers[i]!])));
}
/** null: `id` is not in the list, `to` is no place in it, or it is there already. */
function shift(ids: readonly number[], id: number, to: number): number[] | null {
  const from = ids.indexOf(id);
  if (from < 0 || from === to || !Number.isInteger(to) || to < 0 || to >= ids.length) return null;
  const rest = ids.filter((_, i) => i !== from);
  rest.splice(to, 0, id);
  return rest;
}
export function moveLayered(assets: readonly WAsset[], id: number, dir: "out" | "in"): WAsset[] | null {
  const ids = layerSequence(assets).map((a) => a.id), next = shift(ids, id, ids.indexOf(id) + (dir === "out" ? 1 : -1));
  return next && reseat(assets, next);
}
export function moveLayer(assets: readonly WAsset[], id: number, dir: "out" | "in"): WAsset[] | null {
  const moved = moveLayered(assets, id, dir);
  return moved && applyLayerMeta(moved);
}
/** For dragging: `seq` from the inside out, `to` the wanted place in it. */
export function placeLayer(assets: readonly WAsset[], seq: readonly number[], id: number, to: number): WAsset[] | null {
  const next = layerOrders(assets).has(id) ? shift(seq, id, to) : null;
  return next && applyLayerMeta(reseat(assets, next));
}

// ── adding ──
export type AddError = "worn" | "type" | "accessories" | "layers";
export type AddResult = { assets: WAsset[]; replaced: WAsset[] } | { error: AddError };
function whyNot(assets: readonly WAsset[], item: WAsset, kinds: WearableType[], caps: Caps): AddError | null {
  const type = item.assetType.id, group = isAccessory(type) ? "accessories" : isLayered(type) ? "layered" : null;
  if (has(assets, item.id)) return "worn";
  if (kinds.length && !kinds.some((t) => t.id === type && limitOf(t))) return "type";
  if (!group || countLimits(assets)[group] < caps[group]) return null;
  return group === "layered" ? "layers" : group;
}
export function addAsset(assets: readonly WAsset[], item: WAsset, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): AddResult {
  const kinds = kindsOf(rules), error = whyNot(assets, item, kinds, caps);
  if (error) return { error };
  const { id, name, assetType, currentVersionId } = item, type = assetType.id, place = LAYER_ORDER[type];
  // The newest is in front: counted from there, whoever finds no free place has been on longest.
  let free = isStackType(type) ? Infinity : (limitOf([...kinds, ...FALLBACK_TYPES].find((t) => t.id === type)) || 1) - 1;
  const stay: WAsset[] = [], replaced: WAsset[] = [];
  for (const a of assets) (a.assetType.id !== type || free-- > 0 ? stay : replaced).push(a);
  const entry: WAsset = { id, name, assetType }, extras = { ...item.meta };
  if (place !== undefined) extras.order = place;
  if (currentVersionId) entry.currentVersionId = currentVersionId;
  if (Object.keys(extras).length) entry.meta = extras;
  return { assets: [entry, ...(place === undefined ? withOrders(stay) : pushOut(stay, place))], replaced };
}
// The outfit tools find an item's refusal by "<name>: ". No full stop at the end: callers join several of these.
const refusal = (item: { name: string }, why: AddError, caps: Caps): string => `${item.name}: ${{
  worn: "already on",
  type: "this kind of item can't be worn this way",
  accessories: `no room, the accessory limit is ${caps.accessories}`,
  layers: `no room, the layered clothing limit is ${caps.layered}`,
}[why]}`;

// ── a plan ──
export type Plan = {
  assets: WAsset[]; errors: string[]; replaced: WAsset[]; taken: WAsset[]; added: WAsset[]; limits: Caps;
  /** A hint, never a refusal: Roblox's own editor would not put these on together. */
  beyondEditor: { typeId: number; name: string; count: number; max: number }[];
};
export function editorOverflow(assets: readonly WAsset[], rules?: Rules | null): Plan["beyondEditor"] {
  return kindsOf(rules).flatMap((t) => {
    const count = countOf(assets, t.id), max = limitOf(t);
    return count > max ? [{ typeId: t.id, name: t.name, count, max }] : [];
  });
}
export function buildPlan(current: readonly WAsset[], add: readonly WAsset[], remove: ReadonlySet<number>, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): Plan {
  const plan: Plan = { assets: [], errors: [], replaced: [], taken: [], added: [], limits: caps, beyondEditor: [] };
  for (const a of current) plan[remove.has(a.id) ? "taken" : "assets"].push(a);
  plan.assets = withOrders(plan.assets);
  for (const item of add) {
    const step = addAsset(plan.assets, item, rules, caps);
    if ("error" in step) plan.errors.push(refusal(item, step.error, caps));
    else {
      plan.assets = step.assets;
      plan.replaced.push(...step.replaced);
      plan.added = [...plan.added.filter((a) => !has(step.replaced, a.id)), item]; // a later one can push out an earlier one
    }
  }
  return { ...plan, limits: countLimits(plan.assets), beyondEditor: editorOverflow(plan.assets, rules) };
}
export type DropVerdict = { ok: true } | { ok: false; reason: string };
/** May this item go into the plan? */
export function dropVerdict(cur: readonly WAsset[], planAdd: readonly WAsset[], remove: ReadonlySet<number>, item: WAsset, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): DropVerdict {
  const reason = has(planAdd, item.id) ? `${item.name}: already in the plan` : buildPlan(buildPlan(cur, planAdd, remove, rules, caps).assets, [item], new Set(), rules, caps).errors[0];
  return reason ? { ok: false, reason } : { ok: true };
}

// ── one press ──
export type Toggle = { action: "add" | "remove"; assets: WAsset[]; replaced: WAsset[] } | { error: string };
export function toggleItem(worn: readonly WAsset[], item: WAsset, rules: MaybeRules, caps: Caps = gridCaps(rules)): Toggle {
  const on = has(worn, item.id), plan = buildPlan(worn, on ? [] : [item], new Set(on ? [item.id] : []), rules, caps);
  if (plan.errors.length) return { error: plan.errors.join() };
  return { action: on ? "remove" : "add", assets: plan.assets, replaced: plan.replaced };
}
export function addMany(worn: readonly WAsset[], items: readonly WAsset[], rules: MaybeRules, caps: Caps = gridCaps(rules)): Pick<Plan, "assets" | "added" | "replaced" | "errors"> {
  const already: string[] = [], fresh: WAsset[] = [];
  for (const item of items) if (has(worn, item.id)) already.push(refusal(item, "worn", caps)); else fresh.push(item);
  const { assets, added, replaced, errors } = buildPlan(worn, fresh, new Set(), rules, caps);
  return { assets, added, replaced, errors: already.concat(errors) };
}
/** "2 hats", "1 hair accessory". */
export function wornText(assets: readonly WAsset[], typeId: number, rules?: Rules | null, fallback = "item"): string {
  const named = [...kindsOf(rules), ...assets.map((a) => a.assetType)].find((t) => t.id === typeId && t.name), name = (named?.name ?? fallback).toLowerCase();
  return many(countOf(assets, typeId), name, /(pants|shorts|makeup)$/.test(name) ? name : `${name.replace(/y$/, "ie")}s`);
}
export function toastText(toggle: Exclude<Toggle, { error: string }>, item: WAsset, rules?: Rules | null): string {
  const gone = toggle.replaced.map((a) => a.name).join(", ");
  return `${item.name} is ${toggle.action === "add" ? "on" : "off"}. You wear ${wornText(toggle.assets, item.assetType.id, rules, item.assetType.name)}.${gone ? ` Replaced: ${gone}.` : ""}`;
}

// ── type lists ──
/** Roblox's names and limits (December 2026), until the live rules are here. */
export const FALLBACK_TYPES: WearableType[] = ([
  [2, "T-Shirt"], [8, "Hat", 3], [11, "Shirt"], [12, "Pants"], [19, "Gear"], [27, "Torso"], [28, "Right Arm"], [29, "Left Arm"], [30, "Left Leg"], [31, "Right Leg"],
  [41, "Hair Accessory"], [42, "Face Accessory"], [43, "Neck Accessory"], [44, "Shoulder Accessory"], [45, "Front Accessory"], [46, "Back Accessory"], [47, "Waist Accessory"],
  [48, "Climb Animation"], [50, "Fall Animation"], [51, "Idle Animation"], [52, "Jump Animation"], [53, "Run Animation"], [54, "Swim Animation"], [55, "Walk Animation"],
  [64, "T-Shirt Accessory"], [65, "Shirt Accessory"], [66, "Pants Accessory"], [67, "Jacket Accessory"], [68, "Sweater Accessory"], [69, "Shorts Accessory"], [70, "Left Shoe Accessory"], [71, "Right Shoe Accessory"], [72, "Dress Skirt Accessory"],
  [76, "Eyebrow Accessory"], [77, "Eyelash Accessory"], [78, "Mood Animation"], [79, "Dynamic Head"], [88, "Face Makeup", 6], [89, "Lip Makeup", 6], [90, "Eye Makeup", 6],
] as [number, string, number?][]).map(([id, name, maxNumber = 1]) => ({ id, name, maxNumber }));
export const TYPE_GROUPS: readonly (readonly [string, readonly number[]])[] = [
  ["Hats, hair and accessories", ACCESSORY_TYPES], ["3D layered clothing", LAYERED_TYPES], ["2D shirts and pants", [2, 11, 12]], ["Head and body", [79, 76, 77, 27, 28, 29, 30, 31]],
  ["Face makeup", [88, 89, 90]], ["Movement and mood", [48, 50, 51, 52, 53, 54, 55, 78]],
];
/** What no heading names comes last, so a new type of Roblox is not lost. */
export function typeChoices(rules?: Rules | null): { group: string; types: WearableType[] }[] {
  const live = kindsOf(rules), left = new Map((live.length ? live : FALLBACK_TYPES).filter((t) => limitOf(t) > 0).map((t) => [t.id, t]));
  const pick = (ids: readonly number[]) => ids.flatMap((id) => { const t = left.get(id); left.delete(id); return t ?? []; });
  const choices = TYPE_GROUPS.map(([group, ids]) => ({ group, types: pick(ids) }));
  return [...choices, { group: "Other items", types: [...left.values()] }].filter((c) => c.types.length > 0);
}

// ── item pages ──
export type WearTarget = { id: number; name: string; assetTypeId: number };
export const isWorn = (cur: Look, id: number): boolean => has(cur.assets, id);
export function planWear(cur: Look, target: WearTarget, wear: boolean, rules: Rules | null, caps: Caps = DEFAULT_CAPS): { assets: WAsset[]; lines: string[] } | { error: string } {
  const { id, name, assetTypeId } = target;
  if (isWorn(cur, id) === wear) return { error: wear ? `You already wear ${name}` : `You don't wear ${name}, so there is nothing to take off` };
  const r = toggleItem(cur.assets, { id, name, assetType: { id: assetTypeId, name: kindsOf(rules).find((t) => t.id === assetTypeId)?.name ?? "Unknown" } }, rules, caps);
  return "error" in r ? r : { assets: r.assets, lines: describeDiff(diffLooks(cur, { ...cur, assets: r.assets })) };
}
