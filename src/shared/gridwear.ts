// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (multi-accessory limits Lt/Ft/Bt ~3745-3772, equip toggle Ur ~4399-4460, accessory refinement supportsRefinement/getRefinementBounds ~3675-3695 and the clamp in sn ~5040-5160). Rewritten onto Roxtra's WAsset/Rules types; no RoGold backend, licence or branding.
// Pure logic for "Equip multiple accessories in the editor" (clicks on Roblox's own item cards) and the "Advanced" panel under the avatar
// preview (wear by ID, worn list, layered order, accessory adjust). No DOM, no network: unit tested in test/unit/gridwear.test.mjs.
// Every write it plans is ONE POST avatar.roblox.com/v2/avatar/set-wearing-assets with the whole worn list (wearStep in avatareditor.ts,
// sent through runSteps: whitelist + account re-check).
import {
  ACCESSORY_TYPES, LAYERED_TYPES, MAX_ACCESSORIES, MAX_LAYERED, applyLayerMeta, buildPlan, isAccessory, isLayered, moveLayered,
  type Caps, type Rules, type WAsset,
} from "./avatareditor";

/** avatar-rules fields for accessory adjustment (checked live 2026-12-19: accessoryRefinementTypes [8,42,43,44,45,46] and per-type-name bounds). */
export type Vec = { X: number; Y: number; Z: number };
export type RefineBound = { position?: Record<string, number>; rotation?: Record<string, number>; scale?: Record<string, number> };
export type GridRules = Rules & {
  accessoryRefinementTypes?: number[];
  accessoryRefinementLowerBounds?: Record<string, RefineBound>;
  accessoryRefinementUpperBounds?: Record<string, RefineBound>;
};

/** Types whose card click ADDS instead of swapping: rigid accessories and layered clothing (the stacking types). */
export const isStackType = (t: number) => isAccessory(t) || isLayered(t);

/**
 * How many accessories / layered items the grid lets you wear at once, from avatar-rules: the sum of the per-type maxNumber over the
 * accessory types (live 2026-12-19: Hat 3 + seven single slots = 10, Roblox's documented 10-accessory total) and over the layered types
 * (capped at MAX_LAYERED). avatar-rules has no total field, so the sum is the limit; without rules the documented 10 / 10 are used.
 * Within the total any mix of accessory types is allowed (RoGold "Multiple Accessories": per-type caps lifted, total kept).
 */
export function gridCaps(rules?: Rules | null): Caps {
  const sum = (ids: number[]) => (rules?.wearableAssetTypes ?? []).filter((t) => ids.includes(t.id)).reduce((n, t) => n + Math.max(0, t.maxNumber || 0), 0);
  const a = sum(ACCESSORY_TYPES), l = sum(LAYERED_TYPES);
  return { accessories: a > 0 ? a : MAX_ACCESSORIES, layered: l > 0 ? Math.min(l, MAX_LAYERED) : MAX_LAYERED };
}

export type Toggle = { action: "add" | "remove"; assets: WAsset[]; replaced: WAsset[] } | { error: string };
/** Click on a card: a worn item comes off, anything else goes on top (accessories stack; shirts, pants, bodies replace their slot as Roblox does). */
export function toggleItem(worn: WAsset[], item: WAsset, rules: Rules | null | undefined, caps: Caps = gridCaps(rules)): Toggle {
  if (worn.some((a) => a.id === item.id)) return { action: "remove", assets: buildPlan(worn, [], new Set([item.id]), rules, caps).assets, replaced: [] };
  const p = buildPlan(worn, [item], new Set(), rules, caps);
  if (p.errors.length) return { error: p.errors.join(" ") };
  return { action: "add", assets: p.assets, replaced: p.replaced };
}
/** Several items at once (Wear by ID): each goes on top in order; the ones that break a rule are skipped and explained. */
export function addMany(worn: WAsset[], items: WAsset[], rules: Rules | null | undefined, caps: Caps = gridCaps(rules)) {
  const fresh = items.filter((i) => !worn.some((a) => a.id === i.id));
  const p = buildPlan(worn, fresh, new Set(), rules, caps);
  const already = items.filter((i) => !fresh.includes(i)).map((i) => `${i.name}: already worn`);
  return { assets: p.assets, added: p.added, replaced: p.replaced, errors: [...already, ...p.errors] };
}

const plural = (name: string, n: number) => {
  const s = name.toLowerCase();
  return n === 1 ? s : /y$/.test(s) && !/[aeiou]y$/.test(s) ? s.slice(0, -1) + "ies" : /(s|sh|ch|x)$/.test(s) ? s + "es" : s + "s";
};
/** "3 hats worn", "1 hair accessory worn" (type names from avatar-rules, else the item's own type name). */
export function wornText(assets: WAsset[], typeId: number, rules?: Rules | null, fallback = "item"): string {
  const name = rules?.wearableAssetTypes?.find((t) => t.id === typeId)?.name ?? assets.find((a) => a.assetType.id === typeId)?.assetType.name ?? fallback;
  const n = assets.filter((a) => a.assetType.id === typeId).length;
  return `${n} ${plural(name, n)} worn`;
}
/** The toast after a card click: "Added — 3 hats worn" / "Taken off — 1 hat worn" (+ what a same-slot item replaced). */
export function toastText(t: Exclude<Toggle, { error: string }>, item: WAsset, rules?: Rules | null): string {
  const base = `${t.action === "add" ? "Added" : "Taken off"} — ${wornText(t.assets, item.assetType.id, rules, item.assetType.name)}`;
  return t.replaced.length ? `${base} (replaced ${t.replaced.map((r) => r.name).join(", ")})` : base;
}

// ── Advanced panel: layered order and accessory adjust ──────────────────────
/** Move a layered item one step out/in; the list comes back with full layered meta (order, puffiness, version), or null at an end. */
export function moveLayer(assets: WAsset[], id: number, dir: "out" | "in"): WAsset[] | null {
  const m = moveLayered(assets, id, dir);
  return m ? applyLayerMeta(m) : null;
}
/** Drag order: put layered item `id` at position `to` of the innermost-first sequence (moves one step at a time, so orders stay valid). */
export function placeLayer(assets: WAsset[], seq: number[], id: number, to: number): WAsset[] | null {
  let from = seq.indexOf(id);
  if (from < 0 || to < 0 || to >= seq.length || to === from) return null;
  let cur: WAsset[] | null = assets;
  while (cur && from !== to) { cur = moveLayered(cur, id, to > from ? "out" : "in"); from += to > from ? 1 : -1; }
  return cur ? applyLayerMeta(cur) : null;
}

export const canRefine = (rules: GridRules | null | undefined, typeId: number) => !!rules?.accessoryRefinementTypes?.includes(typeId);
/** Bounds for one accessory type; avatar-rules keys them by the type name without spaces ("FaceAccessory"). RoGold's fallbacks: ±0.25, ±30°, 0.8-1.2. */
export function refineBounds(rules: GridRules | null | undefined, typeName: string) {
  const key = typeName.replace(/\s+/g, "");
  const lo = rules?.accessoryRefinementLowerBounds?.[key], hi = rules?.accessoryRefinementUpperBounds?.[key];
  const pick = (b: RefineBound | undefined, k: "position" | "rotation" | "scale", ax: string, d: number) => { const v = b?.[k]?.[ax]; return typeof v === "number" && Number.isFinite(v) ? v : d; };
  const axis = (k: "position" | "rotation" | "scale", suffix: string, dlo: number, dhi: number) =>
    Object.fromEntries((["X", "Y", "Z"] as const).map((a) => [a, [pick(lo, k, a.toLowerCase() + suffix, dlo), pick(hi, k, a.toLowerCase() + suffix, dhi)] as [number, number]])) as Record<"X" | "Y" | "Z", [number, number]>;
  return { position: axis("position", "Position", -0.25, 0.25), rotation: axis("rotation", "Rotation", -30, 30), scale: axis("scale", "Scale", 0.8, 1.2) };
}
export type Refine = { position: Vec; rotation: Vec; scale: Vec };
export const REFINE_DEFAULT: Refine = { position: { X: 0, Y: 0, Z: 0 }, rotation: { X: 0, Y: 0, Z: 0 }, scale: { X: 1, Y: 1, Z: 1 } };
const vec = (v: unknown, d: Vec): Vec => {
  const o = v && typeof v === "object" ? v as Record<string, unknown> : {};
  const n = (k: "X" | "Y" | "Z") => (typeof o[k] === "number" && Number.isFinite(o[k]) ? o[k] as number : d[k]);
  return { X: n("X"), Y: n("Y"), Z: n("Z") };
};
/** The item's current adjustment (meta from GET v2/avatar/avatar), defaults where missing. */
export const refineOf = (a: WAsset): Refine => ({ position: vec(a.meta?.position, REFINE_DEFAULT.position), rotation: vec(a.meta?.rotation, REFINE_DEFAULT.rotation), scale: vec(a.meta?.scale, REFINE_DEFAULT.scale) });
export type Bounds = ReturnType<typeof refineBounds>;
/** Clamp every axis to the bounds (non-numbers fall back to the default), rounded to 3 decimals. */
export function clampRefine(r: Refine, b: Bounds): Refine {
  const cl = (v: Vec, k: "position" | "rotation" | "scale"): Vec => {
    const out = { ...v };
    for (const ax of ["X", "Y", "Z"] as const) { const [lo, hi] = b[k][ax]; out[ax] = Math.round(Math.max(lo, Math.min(hi, Number.isFinite(v[ax]) ? v[ax] : REFINE_DEFAULT[k][ax])) * 1000) / 1000; }
    return out;
  };
  return { position: cl(r.position, "position"), rotation: cl(r.rotation, "rotation"), scale: cl(r.scale, "scale") };
}
/** Clamp to the type's bounds, then write it into that item's meta (v2 set-wearing-assets AssetMeta: position/rotation/scale {X,Y,Z} + version). */
export function withRefine(assets: WAsset[], id: number, r: Refine, rules: GridRules | null | undefined): { assets: WAsset[] } | { error: string } {
  const a = assets.find((x) => x.id === id);
  if (!a) return { error: "That item is not worn any more." };
  if (!canRefine(rules, a.assetType.id)) return { error: `${a.assetType.name} items cannot be adjusted (avatar-rules).` };
  const c = clampRefine(r, refineBounds(rules, a.assetType.name));
  const meta = { ...a.meta, version: typeof a.meta?.version === "number" ? a.meta.version : 1, position: c.position, rotation: c.rotation, scale: c.scale };
  return { assets: assets.map((x) => (x.id === id ? { ...x, meta } : x)) };
}
