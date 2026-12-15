// Adapted from RoValra (GPL-3.0) content/features/avatar/advanced/assetLogic.js (+ content/core/apis/avatar.js, features/avatar/bodyColors.js, features/games/actions/quickOutfits.js) @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (outfit-roller winner/lock/pool model, ~8190-8274). Only the per-slot roll logic below (rollSlots); rewritten onto Roxtra's own types.
// Pure logic for the "Roxtra avatar tools" panel on /my/avatar. No DOM, no network: unit tested in test/unit/avatareditor.test.mjs.
// Endpoint shapes: Roblox's published avatar API docs (avatar v1/v2/v3 swagger on docsiteassets.roblox.com) and RoValra's production calls.
// Every state-changing request the panel can send is built here and checked by assertAllowedStep() before it goes out.

import { classify, costBreakdown, summarizeCost, type ItemKind, type PriceInfo as OutfitPriceInfo } from "./outfitMath";
import type { V2Avatar } from "./avatar3d"; // type-only: erased at build, no runtime dependency (no import cycle)

// ── Types ────────────────────────────────────────────────────────────────────
export type Meta = Record<string, unknown>;
export type WAsset = { id: number; name: string; assetType: { id: number; name: string }; currentVersionId?: number; meta?: Meta };
export const SCALE_KEYS = ["height", "width", "head", "depth", "proportion", "bodyType"] as const;
export type ScaleKey = (typeof SCALE_KEYS)[number];
export type Scales = Record<ScaleKey, number>;
export const COLOR_KEYS = ["headColor3", "torsoColor3", "leftArmColor3", "rightArmColor3", "leftLegColor3", "rightLegColor3"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
export type Colors = Record<ColorKey, string>;
export type AvatarType = "R6" | "R15";
/** One avatar or outfit, normalised from either API shape. */
export type Look = { type: AvatarType | null; assets: WAsset[]; colors: Colors | null; scales: Scales | null };

export type WearableType = { id: number; name: string; maxNumber: number };
export type PaletteEntry = { brickColorId: number; hexColor: string; name: string };
export type ScaleRule = { min: number; max: number; increment: number };
export type Rules = {
  wearableAssetTypes?: WearableType[];
  scales?: Partial<Record<string, ScaleRule>>;
  bodyColorsPalette?: PaletteEntry[];
};

export const COLOR_LABEL: Record<ColorKey, string> = {
  headColor3: "Head", torsoColor3: "Torso", leftArmColor3: "Left arm", rightArmColor3: "Right arm", leftLegColor3: "Left leg", rightLegColor3: "Right leg",
};

// ── Normalising API data (defensive: bad rows are dropped, never thrown on) ──
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const posInt = (n: unknown): number | null => (typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null);

/** 1 / "1" / "R6" -> R6, 3 / "3" / "R15" -> R15 (avatar API docs say 1|3, outfit details say the name). */
export function normType(v: unknown): AvatarType | null {
  if (v === 1 || v === "1" || v === "R6") return "R6";
  if (v === 3 || v === "3" || v === "R15") return "R15";
  return null;
}
export const typeCode = (t: AvatarType): 1 | 3 => (t === "R6" ? 1 : 3);

export function normHex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (s.startsWith("#")) s = s.slice(1);
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toUpperCase()}` : null;
}

export function normAsset(x: unknown): WAsset | null {
  if (typeof x === "number") { const id = posInt(x); return id ? { id, name: `#${id}`, assetType: { id: 0, name: "Unknown" } } : null; }
  if (!isObj(x)) return null;
  const id = posInt(x.id);
  if (!id) return null;
  const at = isObj(x.assetType) ? x.assetType : {};
  const a: WAsset = {
    id, name: typeof x.name === "string" && x.name ? x.name : `#${id}`,
    assetType: { id: typeof at.id === "number" ? at.id : 0, name: typeof at.name === "string" ? at.name : "Unknown" },
  };
  if (typeof x.currentVersionId === "number") a.currentVersionId = x.currentVersionId;
  if (isObj(x.meta)) a.meta = x.meta;
  return a;
}
const normAssets = (xs: unknown): WAsset[] => {
  const seen = new Set<number>();
  return (Array.isArray(xs) ? xs : []).map(normAsset).filter((a): a is WAsset => !!a && !seen.has(a.id) && !!seen.add(a.id));
};
function normColors(x: unknown): Colors | null {
  if (!isObj(x)) return null;
  const out = {} as Colors;
  for (const k of COLOR_KEYS) { const hx = normHex(x[k]); if (!hx) return null; out[k] = hx; }
  return out;
}
function normScales(x: unknown): Scales | null {
  if (!isObj(x)) return null;
  const out = {} as Scales;
  for (const k of SCALE_KEYS) { const v = x[k]; if (typeof v !== "number" || !Number.isFinite(v)) return null; out[k] = v; }
  return out;
}
/** GET avatar.roblox.com/v2/avatar/avatar */
export const lookFromAvatar = (raw: unknown): Look => {
  const r = isObj(raw) ? raw : {};
  return { type: normType(r.playerAvatarType), assets: normAssets(r.assets), colors: normColors(r.bodyColor3s), scales: normScales(r.scales) };
};
/** GET avatar.roblox.com/v3/outfits/{id}/details (the scale field is `scale`, singular) */
export const lookFromOutfit = (raw: unknown): Look => {
  const r = isObj(raw) ? raw : {};
  return { type: normType(r.playerAvatarType), assets: normAssets(r.assets), colors: normColors(r.bodyColor3s), scales: normScales(r.scale) };
};

// ── Prices and cost ──────────────────────────────────────────────────────────
// One definition of "what it costs" for all of Roxtra: classify()/summarizeCost() in outfitMath.ts (the same rules the item tiles use:
// off-sale rows with price 0 are not free, a Limited costs its cheapest way to own, body parts are not counted).
export type PriceInfo = OutfitPriceInfo;
export type PriceKind = ItemKind;
const LIMITED_KINDS = new Set(["Limited", "LimitedUnique", "Collectible"]);
export const isLimitedInfo = (d?: { itemRestrictions?: string[] } | null) => !!d?.itemRestrictions?.some((r) => LIMITED_KINDS.has(r));
export type Cost = { total: number; paid: number; limited: number; free: number; offSale: number; unknown: number; limitedNoListing: number; exact: boolean; text: string };
export function costOf(assets: { id: number; name?: string; assetType?: { id: number; name?: string } }[], details: Map<number, PriceInfo>): Cost {
  const s = summarizeCost(assets, details);
  return { total: s.total, paid: s.onSaleTotal, limited: s.limitedTotal, free: s.counts.free, offSale: s.counts.offSale, unknown: s.counts.unknown, limitedNoListing: s.counts.limitedNoPrice, exact: s.exact, text: costBreakdown(s) };
}
export type ValueLine = { id: number; name: string; value: number; source: "rap" | "resale" | "none" };
/** Limited value of the worn limiteds: RAP where Roblox has one, else the cheapest listing. */
export function limitedValue(assets: { id: number; name: string }[], details: Map<number, PriceInfo>, rap: Map<number, number>): { total: number; lines: ValueLine[] } {
  const lines: ValueLine[] = [];
  for (const a of assets) {
    const d = details.get(a.id);
    if (!isLimitedInfo(d)) continue;
    const r = rap.get(a.id);
    if (typeof r === "number" && r > 0) lines.push({ id: a.id, name: a.name, value: r, source: "rap" });
    else { const p = classify(d).price; lines.push(p ? { id: a.id, name: a.name, value: p, source: "resale" } : { id: a.id, name: a.name, value: 0, source: "none" }); }
  }
  return { total: lines.reduce((s, l) => s + l.value, 0), lines };
}

// ── Diff: what would change if `target` were worn instead of `cur` ───────────
export type Diff = {
  added: WAsset[]; removed: WAsset[]; kept: WAsset[]; metaChanged: WAsset[];
  type: { from: AvatarType; to: AvatarType } | null;
  scales: { key: ScaleKey; from: number; to: number }[];
  colors: { key: ColorKey; from: string; to: string }[];
  noop: boolean;
};
const stable = (v: unknown): string => JSON.stringify(v, (_k, val) => (isObj(val) ? Object.fromEntries(Object.keys(val).sort().map((k) => [k, val[k]])) : val));
export function diffLooks(cur: Look, target: Look): Diff {
  const cm = new Map(cur.assets.map((a) => [a.id, a]));
  const tm = new Map(target.assets.map((a) => [a.id, a]));
  const added = target.assets.filter((a) => !cm.has(a.id));
  const removed = cur.assets.filter((a) => !tm.has(a.id));
  const kept = target.assets.filter((a) => cm.has(a.id));
  // meta compared only where both sides carry it (an outfit may simply not list meta)
  const metaChanged = kept.filter((a) => { const c = cm.get(a.id)!; return a.meta && c.meta && stable(a.meta) !== stable(c.meta); });
  const type = cur.type && target.type && cur.type !== target.type ? { from: cur.type, to: target.type } : null;
  const scales: Diff["scales"] = [];
  if (cur.scales && target.scales) for (const key of SCALE_KEYS) if (Math.abs(cur.scales[key] - target.scales[key]) >= 0.005) scales.push({ key, from: cur.scales[key], to: target.scales[key] });
  const colors: Diff["colors"] = [];
  if (cur.colors && target.colors) for (const key of COLOR_KEYS) if (cur.colors[key] !== target.colors[key]) colors.push({ key, from: cur.colors[key], to: target.colors[key] });
  const noop = !added.length && !removed.length && !metaChanged.length && !type && !scales.length && !colors.length;
  return { added, removed, kept, metaChanged, type, scales, colors, noop };
}
const names = (xs: WAsset[]) => xs.map((a) => `${a.name} (${a.assetType.name})`).join(", ");
const num = (n: number) => String(Math.round(n * 100) / 100);
/** Plain-language lines for a confirm dialog. `verbs` lets the same diff read as wear / save / overwrite. */
export function describeDiff(d: Diff, verbs = { add: "Put on", remove: "Take off" }): string[] {
  if (d.noop) return ["Nothing would change."];
  const out: string[] = [];
  if (d.removed.length) out.push(`${verbs.remove} (${d.removed.length}): ${names(d.removed)}`);
  if (d.added.length) out.push(`${verbs.add} (${d.added.length}): ${names(d.added)}`);
  if (d.metaChanged.length) out.push(`Adjustments changed on (${d.metaChanged.length}): ${d.metaChanged.map((a) => a.name).join(", ")}`);
  if (d.type) out.push(`Avatar type: ${d.type.from} to ${d.type.to}`);
  if (d.scales.length) out.push(`Body scales: ${d.scales.map((s) => `${s.key} ${num(s.from)} to ${num(s.to)}`).join(", ")}`);
  if (d.colors.length) out.push(`Body colours: ${d.colors.map((c) => `${COLOR_LABEL[c.key]} ${c.from} to ${c.to}`).join(", ")}`);
  return out;
}

// ── Wearing limits and the plan for "equip multiple accessories" ─────────────
/** Accessory asset types (RoValra assetLogic: roavatar-renderer AccessoryAssetTypes). */
export const ACCESSORY_TYPES = [8, 41, 42, 43, 44, 45, 46, 47];
/** Layered clothing types (roavatar-renderer LayeredAssetTypes minus the special ones and makeup). */
export const LAYERED_TYPES = [64, 65, 66, 67, 68, 69, 70, 71, 72];
/** RoValra's MAX_ACCESSORIES / MAX_LAYERED_CLOTHING. These are the totals RoValra's advancedTab.js enforces as a CLIENT cap;
 * Roblox's API docs state no per-type limit, so Roxtra treats these as the *default, configurable* caps. */
export const MAX_ACCESSORIES = 10;
export const MAX_LAYERED = 10;
/** What Roblox's own web editor allows per accessory slot (advisory only, for the "beyond what Roblox's UI allows" warning). */
export const EDITOR_ACCESSORY_CAP = 10;
/** Studio's generous default and the range the setting is clamped to. */
export const DEFAULT_ACCESSORY_CAP = 20;
export const CAP_MIN = 1, CAP_MAX = 64;
export type Caps = { accessories: number; layered: number };
/** A user-supplied cap, sanitised to a whole number in [CAP_MIN, CAP_MAX]; junk falls back to the generous default. */
export function clampCap(n: unknown): number {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) ? Math.max(CAP_MIN, Math.min(CAP_MAX, v)) : DEFAULT_ACCESSORY_CAP;
}
/** Build the pair of caps the plan uses from a single accessory-cap number (layered shares the same cap). */
export const capsFrom = (accessoryCap: unknown): Caps => { const c = clampCap(accessoryCap); return { accessories: c, layered: c }; };
export const DEFAULT_CAPS: Caps = { accessories: MAX_ACCESSORIES, layered: MAX_LAYERED };
/** Default layer order the web editor gives new layered items (RoValra assetLogic via roavatar-renderer). Types listed here REQUIRE meta.order ("7: Required meta is not provided"). */
export const LAYER_ORDER: Record<number, number> = { 76: 0, 77: 1, 70: 5, 71: 5, 66: 6, 69: 7, 72: 8, 64: 9, 65: 10, 68: 11, 67: 12, 41: 13, 88: 14, 89: 15, 90: 16 };
export const isLayered = (t: number) => LAYERED_TYPES.includes(t);
export const isAccessory = (t: number) => ACCESSORY_TYPES.includes(t);
export const hasLayerOrder = (t: number) => LAYER_ORDER[t] !== undefined;

export function countLimits(assets: { assetType: { id: number } }[]): { accessories: number; layered: number } {
  let accessories = 0, layered = 0;
  for (const a of assets) { if (isLayered(a.assetType.id)) layered++; else if (isAccessory(a.assetType.id)) accessories++; }
  return { accessories, layered };
}

const withOrder = (assets: WAsset[]): WAsset[] =>
  assets.map((a) => (!hasLayerOrder(a.assetType.id) || typeof a.meta?.order === "number" ? a : { ...a, meta: { ...a.meta, order: LAYER_ORDER[a.assetType.id] } }));

export type AddError = "alreadyWearing" | "notWearable" | "accessoryLimit" | "layeredLimit";
export type AddResult = { assets: WAsset[]; replaced: WAsset[] } | { error: AddError };
/** Wear one more item on top of `assets`. Same-type items are swapped only for types that allow one (shirt, pants, hats are accessories and stack). */
export function addAsset(assets: WAsset[], item: WAsset, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): AddResult {
  const typeId = item.assetType.id;
  if (assets.some((a) => a.id === item.id)) return { error: "alreadyWearing" };
  const wearable = rules?.wearableAssetTypes?.find((t) => t.id === typeId);
  if (rules?.wearableAssetTypes && (!wearable || wearable.maxNumber === 0)) return { error: "notWearable" };
  const lim = countLimits(assets);
  if (isLayered(typeId)) { if (lim.layered >= caps.layered) return { error: "layeredLimit" }; }
  else if (isAccessory(typeId)) { if (lim.accessories >= caps.accessories) return { error: "accessoryLimit" }; }

  let list = withOrder(assets);
  let replaced: WAsset[] = [];
  if (!isLayered(typeId) && !isAccessory(typeId)) {
    const max = wearable?.maxNumber ?? 1;
    const same = list.filter((a) => a.assetType.id === typeId);
    if (same.length >= max) { replaced = same.slice(0, same.length - max + 1); list = list.filter((a) => !replaced.includes(a)); }
  }
  const next: WAsset = { id: item.id, name: item.name, assetType: { id: typeId, name: item.assetType.name }, ...(item.currentVersionId ? { currentVersionId: item.currentVersionId } : {}), ...(item.meta ? { meta: item.meta } : {}) };
  if (hasLayerOrder(typeId)) {
    const order = LAYER_ORDER[typeId];
    // someone already at this order: push that one and everything above it up by one (what the web editor does)
    if (list.some((a) => hasLayerOrder(a.assetType.id) && a.meta?.order === order)) {
      list = list.map((a) => (hasLayerOrder(a.assetType.id) && (a.meta?.order as number) >= order ? { ...a, meta: { ...a.meta, order: (a.meta!.order as number) + 1 } } : a));
    }
    next.meta = { ...next.meta, order };
  }
  return { assets: [next, ...list], replaced };
}

function addErrorText(kind: AddError, caps: Caps): string {
  switch (kind) {
    case "alreadyWearing": return "already worn";
    case "notWearable": return "this type cannot be worn through the avatar API";
    case "accessoryLimit": return `accessory limit reached (${caps.accessories})`;
    case "layeredLimit": return `layered clothing limit reached (${caps.layered})`;
  }
}
export type Plan = {
  assets: WAsset[]; errors: string[]; replaced: WAsset[]; taken: WAsset[]; added: WAsset[];
  limits: { accessories: number; layered: number };
  /** Types worn more times than Roblox's editor rules (avatar-rules maxNumber) allow: only the API accepts these. */
  beyondEditor: { typeId: number; name: string; count: number; max: number }[];
};
export function editorOverflow(assets: WAsset[], rules?: Rules | null): Plan["beyondEditor"] {
  const out: Plan["beyondEditor"] = [];
  const counts = new Map<number, number>();
  for (const a of assets) counts.set(a.assetType.id, (counts.get(a.assetType.id) ?? 0) + 1);
  for (const [typeId, count] of counts) {
    const t = rules?.wearableAssetTypes?.find((w) => w.id === typeId);
    if (t && count > t.maxNumber) out.push({ typeId, name: t.name, count, max: t.maxNumber });
  }
  return out;
}
/** The worn list after taking off `remove` (ids) and putting on `add`, in order. Items that break a limit are skipped and explained. */
export function buildPlan(current: WAsset[], add: WAsset[], remove: Set<number>, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): Plan {
  let assets = withOrder(current.filter((a) => !remove.has(a.id)));
  const errors: string[] = [], replaced: WAsset[] = [], added: WAsset[] = [];
  for (const item of add) {
    const r = addAsset(assets, item, rules, caps);
    if ("error" in r) { errors.push(`${item.name}: ${addErrorText(r.error, caps)}`); continue; }
    assets = r.assets; replaced.push(...r.replaced); added.push(item);
  }
  return { assets, errors, replaced, added, taken: current.filter((a) => remove.has(a.id)), limits: countLimits(assets), beyondEditor: editorOverflow(assets, rules) };
}

// ── Requests (the only state-changing calls this feature can make) ───────────
export type Step = { label: string; method: "POST" | "PATCH"; url: string; body: unknown };
const AV = "https://avatar.roblox.com";
const META_KEYS = ["order", "puffiness", "position", "rotation", "scale", "headShape", "staticFacialAnimation"] as const;
/** Same fields RoValra's toWearingPayload keeps (id, assetType, meta with version, currentVersionId), plus the two dynamic-head meta fields from the API docs. */
export function wearingPayload(assets: WAsset[]): { assets: Record<string, unknown>[] } {
  return {
    assets: assets.map((a) => {
      const p: Record<string, unknown> = { id: a.id, assetType: { id: a.assetType.id, name: a.assetType.name } };
      if (a.meta) {
        const meta: Record<string, unknown> = { version: typeof a.meta.version === "number" ? a.meta.version : 1 };
        for (const k of META_KEYS) if (a.meta[k] !== undefined && a.meta[k] !== null) meta[k] = a.meta[k];
        p.meta = meta;
      }
      if (a.currentVersionId) p.currentVersionId = a.currentVersionId;
      return p;
    }),
  };
}
export const wearStep = (assets: WAsset[], label = "Set worn items"): Step => ({ label, method: "POST", url: `${AV}/v2/avatar/set-wearing-assets`, body: wearingPayload(assets) });
export const colorsStep = (colors: Colors): Step => ({ label: "Set body colours", method: "POST", url: `${AV}/v2/avatar/set-body-colors`, body: Object.fromEntries(COLOR_KEYS.map((k) => [k, colors[k]])) });
export const scalesStep = (s: Scales): Step => ({ label: "Set body scales", method: "POST", url: `${AV}/v1/avatar/set-scales`, body: Object.fromEntries(SCALE_KEYS.map((k) => [k, s[k]])) });
export const typeStep = (t: AvatarType): Step => ({ label: `Switch to ${t}`, method: "POST", url: `${AV}/v1/avatar/set-player-avatar-type`, body: { playerAvatarType: typeCode(t) } });

/** Wear an outfit. Order matters: the R6/R15 switch first (it changes what can be worn), then colours, items, scales. */
export function wearOutfitSteps(cur: Look, out: Look): Step[] {
  const steps: Step[] = [];
  if (out.type && out.type !== cur.type) steps.push(typeStep(out.type));
  if (out.colors) steps.push(colorsStep(out.colors));
  steps.push(wearStep(out.assets, "Set worn items"));
  if (out.scales) steps.push(scalesStep(out.scales));
  return steps;
}

export const OUTFIT_TYPE_AVATAR = 1; // outfits are listed with outfitType=1 ("Avatar")
export const MAX_OUTFIT_NAME = 100; // UNVERIFIED: the docs only say "4: Invalid outfit name"
export function checkOutfitName(name: string): string | null {
  const n = name.trim();
  if (!n) return "Give the outfit a name.";
  if (n.length > MAX_OUTFIT_NAME) return `Outfit names are limited to ${MAX_OUTFIT_NAME} characters here.`;
  return null;
}
function outfitBody(name: string, look: Look): Record<string, unknown> {
  return {
    name: name.trim(),
    bodyColor3s: look.colors ? Object.fromEntries(COLOR_KEYS.map((k) => [k, look.colors![k]])) : undefined,
    assets: wearingPayload(look.assets).assets,
    scale: look.scales ? Object.fromEntries(SCALE_KEYS.map((k) => [k, look.scales![k]])) : undefined,
    playerAvatarType: look.type ?? undefined,
    outfitType: OUTFIT_TYPE_AVATAR,
  };
}
export const createOutfitStep = (name: string, look: Look): Step => ({ label: "Save as new outfit", method: "POST", url: `${AV}/v3/outfits/create`, body: outfitBody(name, look) });
export const overwriteOutfitStep = (id: number, name: string, look: Look): Step => {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`bad outfit id: ${id}`);
  return { label: "Replace outfit", method: "PATCH", url: `${AV}/v3/outfits/${id}`, body: outfitBody(name, look) };
};

const ALLOWED: [Step["method"], RegExp][] = [
  ["POST", /^https:\/\/avatar\.roblox\.com\/v2\/avatar\/set-wearing-assets$/],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v2\/avatar\/set-body-colors$/],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v1\/avatar\/set-scales$/],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v1\/avatar\/set-player-avatar-type$/],
  ["POST", /^https:\/\/avatar\.roblox\.com\/v3\/outfits\/create$/],
  ["PATCH", /^https:\/\/avatar\.roblox\.com\/v3\/outfits\/[1-9]\d{0,15}$/],
];
/** Throws unless the step is one of the six requests above. Called right before every write. */
export function assertAllowedStep(s: Step): Step {
  if (!ALLOWED.some(([m, re]) => m === s.method && re.test(s.url))) throw new Error(`blocked request: ${s.method} ${s.url}`);
  return s;
}

/** Result of set-wearing-assets: success false or invalidAssetIds means something was not worn. */
export function parseWearResult(res: unknown): { ok: boolean; invalid: number[] } {
  const r = isObj(res) ? res : {};
  const invalid = Array.isArray(r.invalidAssetIds) ? r.invalidAssetIds.filter((n): n is number => typeof n === "number") : [];
  return { ok: r.success !== false && invalid.length === 0, invalid };
}
/** Roblox error bodies look like {errors:[{code,message}]}. */
export function errorText(body: unknown, fallback: string): string {
  const e = isObj(body) && Array.isArray(body.errors) ? body.errors[0] : null;
  return isObj(e) && typeof e.message === "string" ? `${e.message}${typeof e.code === "number" ? ` (code ${e.code})` : ""}` : fallback;
}

// ── Body scales and colours ──────────────────────────────────────────────────
/** Public avatar-rules values (checked 2026-12-15), used until the live rules load. depth has no rule: it is carried unchanged. */
export const FALLBACK_SCALE_RULES: Record<string, ScaleRule> = {
  height: { min: 0.9, max: 1.05, increment: 0.01 }, width: { min: 0.7, max: 1.0, increment: 0.01 }, head: { min: 0.95, max: 1.0, increment: 0.01 },
  proportion: { min: 0, max: 1, increment: 0.01 }, bodyType: { min: 0, max: 1, increment: 0.01 },
};
export const EDITABLE_SCALES: ScaleKey[] = ["height", "width", "head", "proportion", "bodyType"];
/** Validate typed scale values: exact numbers, rounded to the rule's increment, never clamped silently. */
export function validateScales(input: Partial<Record<ScaleKey, string | number>>, current: Scales, rules?: Rules | null): { ok: boolean; scales: Scales; errors: string[] } {
  const scales = { ...current };
  const errors: string[] = [];
  for (const k of EDITABLE_SCALES) {
    const raw = input[k];
    if (raw === undefined || raw === "") continue;
    const v = typeof raw === "number" ? raw : Number(String(raw).trim().replace(",", "."));
    const rule = rules?.scales?.[k] ?? FALLBACK_SCALE_RULES[k];
    if (!Number.isFinite(v)) { errors.push(`${k}: "${raw}" is not a number`); continue; }
    const step = rule.increment || 0.01;
    const rounded = Math.round(v / step) * step;
    const r = Math.round(rounded * 1e4) / 1e4;
    if (r < rule.min - 1e-9 || r > rule.max + 1e-9) { errors.push(`${k}: ${v} is outside ${rule.min} to ${rule.max}`); continue; }
    scales[k] = r;
  }
  return { ok: errors.length === 0, scales, errors };
}

export type ParsedColor = { ok: true; hex: string; brickColorId?: number; name?: string } | { ok: false; error: string };
/** "#FF8800", "ff8800", "#f80", "194" or "BrickColor 194" (id), or a palette colour name. A # always means hex; 1-4 digits mean a BrickColor id. */
export function parseColor(text: string, palette: PaletteEntry[] = []): ParsedColor {
  const t = text.trim();
  if (!t) return { ok: false, error: "Enter a hex colour like #FF8800 or a BrickColor number." };
  const byId = (id: number): ParsedColor => {
    const e = palette.find((p) => p.brickColorId === id);
    const hex = e && normHex(e.hexColor);
    return e && hex ? { ok: true, hex, brickColorId: id, name: e.name } : { ok: false, error: `BrickColor ${id} is not in Roblox's allowed palette.` };
  };
  const brick = /^(?:brick\s*color\s*[:#]?\s*)(\d{1,5})$/i.exec(t);
  if (brick) return byId(Number(brick[1]));
  if (t.startsWith("#")) { const hex = normHex(t); return hex ? { ok: true, hex } : { ok: false, error: `"${t}" is not a valid hex colour.` }; }
  if (/^\d{1,4}$/.test(t)) return byId(Number(t));
  if (/^[0-9a-f]{6}$/i.test(t) || (/^[0-9a-f]{3}$/i.test(t) && /[a-f]/i.test(t))) { const hex = normHex(t)!; return { ok: true, hex }; }
  const named = palette.find((p) => p.name.toLowerCase() === t.toLowerCase());
  if (named) return byId(named.brickColorId);
  return { ok: false, error: `"${t}" is not a hex colour, a BrickColor number or a palette colour name.` };
}
/** Palette name for a hex, when Roblox's palette has exactly that colour. */
export const nameOfHex = (hex: string, palette: PaletteEntry[]): string | null => palette.find((p) => normHex(p.hexColor) === normHex(hex))?.name ?? null;

// ── Owned items: filtering and paging ────────────────────────────────────────
export type OwnedItem = { id: number; name: string; typeId: number; typeName: string; creator?: string };
export type ItemFilter = { q: string; typeId: number | 0; creator: string };
export function filterItems(items: OwnedItem[], f: ItemFilter): OwnedItem[] {
  const q = f.q.trim().toLowerCase(), cr = f.creator.trim().toLowerCase();
  return items.filter((i) =>
    (!f.typeId || i.typeId === f.typeId) &&
    (!q || i.name.toLowerCase().includes(q) || String(i.id) === q) &&
    (!cr || (i.creator ?? "").toLowerCase().includes(cr)));
}
/** Pages the panel may fetch on its own (without a click on Load more) per category selection. */
export const MAX_AUTO_PAGES = 2;
export const autoLoadAllowed = (pagesAlreadyAuto: number) => pagesAlreadyAuto < MAX_AUTO_PAGES;
export const INVENTORY_PAGE = 50;
export function inventoryUrl(assetTypeId: number, token?: string | null): string {
  if (!Number.isSafeInteger(assetTypeId) || assetTypeId <= 0) throw new Error(`bad asset type: ${assetTypeId}`);
  const p = new URLSearchParams({ sortOption: "1", pageLimit: String(INVENTORY_PAGE), "itemCategories[0].ItemSubType": String(assetTypeId), "itemCategories[0].ItemType": "Asset" });
  if (token) p.set("pageToken", token);
  return `${AV}/v1/avatar-inventory?${p}`;
}
export const outfitsUrl = (uid: number, token?: string | null): string => {
  if (!Number.isSafeInteger(uid) || uid <= 0) throw new Error(`bad user id: ${uid}`);
  const p = new URLSearchParams({ outfitType: "1", page: "1", itemsPerPage: "50", isEditable: "true" });
  if (token) p.set("paginationToken", token);
  return `${AV}/v2/avatar/users/${uid}/outfits?${p}`;
};
export const outfitDetailsUrl = (id: number): string => {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`bad outfit id: ${id}`);
  return `${AV}/v3/outfits/${id}/details`;
};
export const AVATAR_URL = `${AV}/v2/avatar/avatar`;
export const RULES_URL = `${AV}/v1/avatar-rules`;

/** Groups for the category picker; ids not listed fall into "Other". Names come from avatar-rules (or the fallback list below). */
export const TYPE_GROUPS: [string, number[]][] = [
  ["Accessories", [8, 41, 42, 43, 44, 45, 46, 47]],
  ["Layered clothing", [64, 65, 66, 67, 68, 69, 70, 71, 72]],
  ["Classic clothing", [2, 11, 12]],
  ["Head, face and body", [79, 76, 77, 27, 28, 29, 30, 31]],
  ["Makeup", [88, 89, 90]],
  ["Animations", [48, 50, 51, 52, 53, 54, 55, 78]],
];
export const FALLBACK_TYPES: WearableType[] = [
  [2, "T-Shirt", 1], [8, "Hat", 3], [11, "Shirt", 1], [12, "Pants", 1], [19, "Gear", 1], [27, "Torso", 1], [28, "Right Arm", 1], [29, "Left Arm", 1], [30, "Left Leg", 1], [31, "Right Leg", 1],
  [41, "Hair Accessory", 1], [42, "Face Accessory", 1], [43, "Neck Accessory", 1], [44, "Shoulder Accessory", 1], [45, "Front Accessory", 1], [46, "Back Accessory", 1], [47, "Waist Accessory", 1],
  [48, "Climb Animation", 1], [50, "Fall Animation", 1], [51, "Idle Animation", 1], [52, "Jump Animation", 1], [53, "Run Animation", 1], [54, "Swim Animation", 1], [55, "Walk Animation", 1],
  [64, "T-Shirt Accessory", 1], [65, "Shirt Accessory", 1], [66, "Pants Accessory", 1], [67, "Jacket Accessory", 1], [68, "Sweater Accessory", 1], [69, "Shorts Accessory", 1],
  [70, "Left Shoe Accessory", 1], [71, "Right Shoe Accessory", 1], [72, "Dress Skirt Accessory", 1], [76, "Eyebrow Accessory", 1], [77, "Eyelash Accessory", 1], [78, "Mood Animation", 1],
  [79, "Dynamic Head", 1], [88, "Face Makeup", 6], [89, "Lip Makeup", 6], [90, "Eye Makeup", 6],
].map(([id, name, maxNumber]) => ({ id: id as number, name: name as string, maxNumber: maxNumber as number }));
export function typeChoices(rules?: Rules | null): { group: string; types: WearableType[] }[] {
  const all = (rules?.wearableAssetTypes?.length ? rules.wearableAssetTypes : FALLBACK_TYPES).filter((t) => t.maxNumber > 0);
  const used = new Set<number>();
  const out = TYPE_GROUPS.map(([group, ids]) => ({ group, types: ids.map((id) => all.find((t) => t.id === id)).filter((t): t is WearableType => !!t) }));
  out.forEach((g) => g.types.forEach((t) => used.add(t.id)));
  out.push({ group: "Other", types: all.filter((t) => !used.has(t.id)) });
  return out.filter((g) => g.types.length);
}
const typeNameOf = (id: number): string => FALLBACK_TYPES.find((t) => t.id === id)?.name ?? "Unknown";

// ── Live 3D preview: a Look as a render-ready V2 avatar ──────────────────────
/** Convert a normalised Look to the V2 avatar shape renderBody() wants (shared/avatar3d.ts). Body colour keys already match. */
export function lookToV2(look: Look): V2Avatar {
  return {
    playerAvatarType: look.type ?? "R15",
    scales: look.scales ? { ...look.scales } : {},
    bodyColor3s: look.colors ? { ...look.colors } : {},
    assets: look.assets.map((a) => ({
      id: a.id, assetType: { id: a.assetType.id, name: a.assetType.name },
      ...(a.currentVersionId ? { currentVersionId: a.currentVersionId } : {}),
      ...(a.meta ? { meta: a.meta } : {}),
    })),
  };
}

// ── Shareable look code (a local string; importing it only PREVIEWS, it never applies) ───────────────
export const LOOKCODE_PREFIX = "RXA1~";
type LookPayload = { v: 1; t: 0 | 1; a: [number, number][]; c: string[] | null; s: number[] | null };
const b64urlEncode = (s: string): string => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlDecode = (s: string): string => atob(s.replace(/-/g, "+").replace(/_/g, "/"));
/** Encode a Look as a compact, versioned, local string. Item names are NOT stored (ids + type ids are): a decoded look shows "#id" until names resolve. */
export function encodeLook(look: Look): string {
  const payload: LookPayload = {
    v: 1, t: look.type === "R6" ? 1 : 0,
    a: look.assets.map((a) => [a.id, a.assetType.id] as [number, number]),
    c: look.colors ? COLOR_KEYS.map((k) => look.colors![k].replace("#", "")) : null,
    s: look.scales ? SCALE_KEYS.map((k) => Math.round(look.scales![k] * 1000) / 1000) : null,
  };
  return LOOKCODE_PREFIX + b64urlEncode(JSON.stringify(payload));
}
/** Decode a look code back to a Look, or null for anything malformed (wrong prefix, bad base64, bad JSON, wrong version/shape). */
export function decodeLook(code: string): Look | null {
  const s = (code ?? "").trim();
  if (!s.startsWith(LOOKCODE_PREFIX)) return null;
  let json: string;
  try { json = b64urlDecode(s.slice(LOOKCODE_PREFIX.length)); } catch { return null; }
  let p: unknown;
  try { p = JSON.parse(json); } catch { return null; }
  if (!isObj(p) || p.v !== 1 || !Array.isArray(p.a)) return null;
  const seen = new Set<number>();
  const assets: WAsset[] = [];
  for (const row of p.a as unknown[]) {
    if (!Array.isArray(row)) return null;
    const id = posInt(row[0]);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const tid = typeof row[1] === "number" && Number.isSafeInteger(row[1]) ? (row[1] as number) : 0;
    assets.push({ id, name: `#${id}`, assetType: { id: tid, name: typeNameOf(tid) } });
  }
  let colors: Colors | null = null;
  if (Array.isArray(p.c) && p.c.length === COLOR_KEYS.length) {
    const out = {} as Colors; let ok = true;
    COLOR_KEYS.forEach((k, i) => { const hx = normHex((p.c as unknown[])[i]); if (!hx) ok = false; else out[k] = hx; });
    if (ok) colors = out;
  }
  let scales: Scales | null = null;
  if (Array.isArray(p.s) && p.s.length === SCALE_KEYS.length) {
    const out = {} as Scales; let ok = true;
    SCALE_KEYS.forEach((k, i) => { const v = Number((p.s as unknown[])[i]); if (!Number.isFinite(v)) ok = false; else out[k] = v; });
    if (ok) scales = out;
  }
  return { type: (p.t === 1 ? "R6" : "R15") as AvatarType, assets, colors, scales };
}

// ── Copy helpers (plain text for the clipboard) ──────────────────────────────
export const assetIdsText = (look: Look): string => look.assets.map((a) => a.id).join(", ");
export const itemListText = (look: Look): string => look.assets.map((a) => `${a.name} (${a.assetType.name}) #${a.id}`).join("\n");

// ── Outfit roller (RoGold-derived: per-slot winners with locks, no duplicate asset across slots) ──────────
export type RollSlot = { typeId: number; typeName: string; pool: WAsset[] };
/**
 * Pick one winner per slot. A locked slot keeps its current winner; other slots pick a random item from their pool,
 * preferring items not already used by another slot this roll (so you don't get the same asset twice). Deterministic
 * when `rng` is injected (unit tests). Mirrors RoGold's roller model (chunk-118 ~8190-8274), on Roxtra's WAsset type.
 */
export function rollSlots(slots: RollSlot[], locked: Map<number, WAsset>, rng: () => number = Math.random): WAsset[] {
  const used = new Set<number>();
  for (const w of locked.values()) used.add(w.id);
  const out: WAsset[] = [];
  for (const s of slots) {
    const lk = locked.get(s.typeId);
    if (lk) { out.push(lk); continue; }
    if (!s.pool.length) continue;
    const fresh = s.pool.filter((a) => !used.has(a.id));
    const pool = fresh.length ? fresh : s.pool; // if everything's taken, allow a repeat rather than skip the slot
    const pick = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))];
    used.add(pick.id);
    out.push(pick);
  }
  return out;
}
/** The worn list after a roll: everything you wear now whose type is NOT a rolled slot, plus the winners (RoGold's clearAssetTypes + batch). */
export function applyRoll(current: WAsset[], slots: RollSlot[], winners: WAsset[]): WAsset[] {
  const slotTypes = new Set(slots.map((s) => s.typeId));
  return [...current.filter((a) => !slotTypes.has(a.assetType.id)), ...winners];
}
