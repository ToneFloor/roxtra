// Adapted from RoValra (GPL-3.0) content/features/avatar/advanced/assetLogic.js (+ content/core/apis/avatar.js, features/avatar/bodyColors.js, features/games/actions/quickOutfits.js) @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (outfit-roller winner/lock/pool model, ~8190-8274). Only the per-slot roll logic below (rollSlots); rewritten onto Roxtra's own types.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (chunk-5: outfit rotator rules 201296-201584; GameOutfitAssignments 127046-127177; v4 avatar PATCH shape + layered meta 31192-31385, 32282-32578), src/main-deferred/chunk-97.js (emote slots 1-8 ~6525-6551, layered move ~6198-6248). Sections "Emote slots", "Layered clothing order", "Outfit rotator", "Outfit per game" below.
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
  ["PATCH", /^https:\/\/avatar\.roblox\.com\/v4\/avatar$/], // emote slots (emoteStep) and thumbnail camera/pose (thumbcam.ts thumbStep) only: RoGold's UpdateEmotes / UpdateThumbnailCustomizations calls
];
/** The v4 PATCH can change anything on the avatar; Roxtra only ever sends these update types through it, and only in the config half. */
const V4_TYPES = new Set(["UpdateEmotes", "UpdateThumbnailCustomizations"]);
function v4BodyOk(body: unknown): boolean {
  if (!isObj(body) || !Array.isArray(body.updateTypes) || !body.updateTypes.length || !body.updateTypes.every((t) => V4_TYPES.has(t as string))) return false;
  const def = body.avatarDefinition;
  return isObj(def) && def.updateAvatarModel === undefined && isObj(def.updateAvatarConfig);
}
/** Throws unless the step is one of the seven requests above (a v4 PATCH also only with the update types above). Called right before every write. */
export function assertAllowedStep(s: Step): Step {
  if (!ALLOWED.some(([m, re]) => m === s.method && re.test(s.url))) throw new Error(`blocked request: ${s.method} ${s.url}`);
  if (s.url.endsWith("/v4/avatar") && !v4BodyOk(s.body)) throw new Error(`blocked request: ${s.method} ${s.url} (update types)`);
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

// ── Drag-to-add: would this item go into the plan? (used while an item is dragged over a drop zone) ──
export type DropVerdict = { ok: true } | { ok: false; reason: string };
/** Whether `item` can be added on top of the plan (worn list, minus `remove`, plus `planAdd`). Same rules as the "+ Wear plan" button. */
export function dropVerdict(cur: WAsset[], planAdd: WAsset[], remove: Set<number>, item: WAsset, rules?: Rules | null, caps: Caps = DEFAULT_CAPS): DropVerdict {
  const base = buildPlan(cur, planAdd.filter((a) => a.id !== item.id), remove, rules, caps).assets;
  if (planAdd.some((a) => a.id === item.id)) return { ok: false, reason: `${item.name} is already in your plan` };
  const r = addAsset(base, item, rules, caps);
  return "error" in r ? { ok: false, reason: `${item.name}: ${addErrorText(r.error, caps)}` } : { ok: true };
}

// ── Emote slots (RoGold chunk-97 ~6525-6551: 8 slots, assigning replaces that slot; saved by its v4 PATCH, "UpdateEmotes") ──
export const EMOTE_SLOTS = 8;
export const EMOTE_ASSET_TYPE = 61; // "Emote Animation" in avatar-inventory (RoGold: ItemSubType EmoteAnimation)
export type Emote = { assetId: number; name: string };
/** Index 0 is slot 1. null = empty slot. */
export type EmoteSlots = (Emote | null)[];
export const emptyEmoteSlots = (): EmoteSlots => Array.from({ length: EMOTE_SLOTS }, () => null);
export const validEmoteSlot = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= EMOTE_SLOTS;
/** `emotes` from GET avatar v2 (`[{assetId, assetName, position}]`). Bad rows and duplicate positions are dropped, never thrown on. */
export function emotesFromAvatar(raw: unknown): EmoteSlots {
  const out = emptyEmoteSlots();
  const rows = isObj(raw) && Array.isArray(raw.emotes) ? raw.emotes : [];
  for (const r of rows) {
    if (!isObj(r)) continue;
    const id = posInt(r.assetId ?? r.id), pos = r.position;
    if (!id || !validEmoteSlot(pos) || out[pos - 1]) continue;
    out[pos - 1] = { assetId: id, name: typeof r.assetName === "string" && r.assetName ? r.assetName : typeof r.name === "string" && r.name ? r.name : `#${id}` };
  }
  return out;
}
/** Put `emote` in `slot` (1-8), or empty the slot with null. An emote already in another slot MOVES (never sits in two slots). Returns a new array. */
export function setEmoteSlot(slots: EmoteSlots, slot: number, emote: Emote | null): EmoteSlots {
  if (!validEmoteSlot(slot)) throw new Error(`bad emote slot: ${slot}`);
  const next = slots.map((s, i) => (emote && s && s.assetId === emote.assetId && i !== slot - 1 ? null : s));
  next[slot - 1] = emote ? { assetId: emote.assetId, name: emote.name } : null;
  return next;
}
export type EmoteChange = { slot: number; from: Emote | null; to: Emote | null };
export function diffEmotes(cur: EmoteSlots, next: EmoteSlots): EmoteChange[] {
  const out: EmoteChange[] = [];
  for (let i = 0; i < EMOTE_SLOTS; i++) if ((cur[i]?.assetId ?? 0) !== (next[i]?.assetId ?? 0)) out.push({ slot: i + 1, from: cur[i] ?? null, to: next[i] ?? null });
  return out;
}
export const describeEmoteChanges = (ch: EmoteChange[]): string[] =>
  ch.length ? ch.map((c) => `Slot ${c.slot}: ${c.from ? c.from.name : "empty"} to ${c.to ? c.to.name : "empty"}`) : ["Nothing would change."];
/**
 * The whole emote bar in ONE request: PATCH /v4/avatar with updateTypes ["UpdateEmotes"] and the filled slots (position + assetId).
 * RoGold sends exactly this shape (main-1.js 32552-32576). Slots you leave empty are simply not listed, which empties them.
 */
export function emoteStep(slots: EmoteSlots): Step {
  const emoteRequestModels = slots.flatMap((s, i) => (s ? [{ assetId: s.assetId, position: i + 1 }] : []));
  return { label: `Set emote slots (${emoteRequestModels.length} filled)`, method: "PATCH", url: `${AV}/v4/avatar`, body: { updateTypes: ["UpdateEmotes"], avatarDefinition: { updateAvatarConfig: { emoteRequestModels } } } };
}
/** v4 PATCH answers {success, invalidAssets, validation:{invalidEmotes:[{assetId,position,error}]}}; RoGold only accepts success === true. */
export function parseEmoteResult(res: unknown): { ok: boolean; invalid: number[] } {
  const r = isObj(res) ? res : {};
  const v = isObj(r.validation) ? r.validation : {};
  const invalid = [...(Array.isArray(v.invalidEmotes) ? v.invalidEmotes : []), ...(Array.isArray(r.invalidAssets) ? r.invalidAssets : [])]
    .map((x) => (isObj(x) ? x.assetId ?? x.id : null)).filter((n): n is number => typeof n === "number");
  return { ok: r.success === true && invalid.length === 0, invalid };
}

// ── Layered clothing order (RoGold chunk-97 ~6198-6248 moves one step; meta shape main-1.js 31192-31228: order + puffiness + version) ──
const orderOf = (a: WAsset): number => (typeof a.meta?.order === "number" ? a.meta.order : LAYER_ORDER[a.assetType.id] ?? 0);
/** Layered items from the innermost layer (lowest meta.order) to the outermost; equal orders keep their list order. */
export function layerSequence(assets: WAsset[]): WAsset[] {
  return assets.map((a, i) => ({ a, i })).filter(({ a }) => isLayered(a.assetType.id)).sort((x, y) => orderOf(x.a) - orderOf(y.a) || x.i - y.i).map(({ a }) => a);
}
/** id -> order for every layered item, innermost first (what the plan remembers after a move). */
export const layerOrders = (assets: WAsset[]): Map<number, number> => new Map(layerSequence(assets).map((a) => [a.id, orderOf(a)]));
/** Layered items with these orders set (id -> order); every other item is returned untouched. */
export function applyOrders(assets: WAsset[], orders: Map<number, number>): WAsset[] {
  return assets.map((a) => (isLayered(a.assetType.id) && orders.has(a.id) ? { ...a, meta: { ...a.meta, order: orders.get(a.id) } } : a));
}
/**
 * Move one layered item a step outward ("out" = drawn over the others, higher order) or inward. Returns the new list, or null at either end.
 * The orders handed out stay strictly increasing along the new sequence (a tie between neighbours is broken, never kept), so the swap always takes effect.
 */
export function moveLayered(assets: WAsset[], id: number, dir: "out" | "in"): WAsset[] | null {
  const seq = layerSequence(assets);
  const j = seq.findIndex((a) => a.id === id);
  const k = j + (dir === "out" ? 1 : -1);
  if (j < 0 || k < 0 || k >= seq.length) return null;
  const base = seq.map(orderOf);
  const next = [...seq]; [next[j], next[k]] = [next[k], next[j]];
  const orders = new Map<number, number>();
  let prev = -Infinity;
  next.forEach((a, i) => { const o = Math.max(base[i], prev + 1); orders.set(a.id, o); prev = o; });
  return applyOrders(assets, orders);
}
/** Layered items carry the full meta Roblox expects with an order: {order, puffiness (kept, else 1), version (kept, else 1)}. */
export function applyLayerMeta(assets: WAsset[]): WAsset[] {
  return assets.map((a) => (!isLayered(a.assetType.id) ? a : { ...a, meta: { ...a.meta, order: orderOf(a), puffiness: typeof a.meta?.puffiness === "number" ? a.meta.puffiness : 1, version: typeof a.meta?.version === "number" ? a.meta.version : 1 } }));
}
/** One set-wearing-assets with the whole worn list and the layered items' meta.order (sent through wearingPayload: {version, order, puffiness}). */
export const layerOrderStep = (assets: WAsset[]): Step => wearStep(applyLayerMeta(assets), `Set layer order (${layerSequence(assets).length} layered)`);

// ── Outfit rotator (RoGold main-1.js 201296-201584 Sw/chunk-5; runner 143867-143923) ──
export const ROTATOR_KEY = "roxtra.outfitRotator";
export const ROTATION_INTERVALS = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440]; // minutes (RoGold `to`)
export const DEFAULT_INTERVAL = 60, MAX_INTERVAL = 1440;
export const MIN_ROTATION_OUTFITS = 2, MAX_ROTATION_OUTFITS = 100; // RoGold Hi / ro
export const ROTATOR_MIN_DELAY_MS = 20_000, ROTATOR_JITTER_MS = 5_000; // RoGold Mw / Ow: never rotate the second a page opens, and spread tabs apart
export const ROTATOR_CLAIM_WAIT_MS = 1_500; // RoGold X3: after claiming, wait, re-read, and only the tab whose claim survived wears
export const ROTATOR_CLAIM_STALE_MS = 60_000; // RoGold eG: a claim older than this is a crashed tab and may be taken over
export type RotatorState = {
  enabled: boolean; userId: number; outfitIds: number[]; intervalMinutes: number;
  lastRotatedAt: number; lastOutfitId: number | null; lastOutfitName: string | null; lastResult: "worn" | "failed" | null; claim: string | null;
};
export const DEFAULT_ROTATOR: RotatorState = { enabled: false, userId: 0, outfitIds: [], intervalMinutes: DEFAULT_INTERVAL, lastRotatedAt: 0, lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null };
/** The smallest allowed interval that is at least `n`; junk falls back to an hour, anything above a day to a day. */
export const clampInterval = (n: unknown): number => (typeof n !== "number" || !Number.isFinite(n) ? DEFAULT_INTERVAL : ROTATION_INTERVALS.find((v) => v >= n) ?? MAX_INTERVAL);
export function normalizeRotator(raw: unknown): RotatorState {
  if (!isObj(raw)) return { ...DEFAULT_ROTATOR, outfitIds: [] };
  const ids = Array.isArray(raw.outfitIds) ? [...new Set(raw.outfitIds.map(posInt).filter((n): n is number => !!n))].slice(0, MAX_ROTATION_OUTFITS) : [];
  return {
    enabled: raw.enabled === true, userId: posInt(raw.userId) ?? 0, outfitIds: ids, intervalMinutes: clampInterval(raw.intervalMinutes),
    lastRotatedAt: typeof raw.lastRotatedAt === "number" && Number.isFinite(raw.lastRotatedAt) ? raw.lastRotatedAt : 0,
    lastOutfitId: posInt(raw.lastOutfitId), lastOutfitName: typeof raw.lastOutfitName === "string" ? raw.lastOutfitName : null,
    lastResult: raw.lastResult === "worn" || raw.lastResult === "failed" ? raw.lastResult : null, claim: typeof raw.claim === "string" ? raw.claim : null,
  };
}
/** Right before a rotation wears anything, the rotator's owner is compared with the account Roblox reports RIGHT NOW (not the one the
 *  tab loaded as: the account can be switched while a tab stays open). "go" = same account; "stop" = a different account is signed in
 *  (the rotation is switched off, it must never touch another account's avatar); "wait" = the lookup failed, skip this round and keep the state. */
export function rotatorAccountCheck(ownerId: number, signedIn: number | null): "go" | "stop" | "wait" {
  if (!(ownerId > 0)) return "stop";
  if (signedIn === null) return "wait";
  return signedIn === ownerId ? "go" : "stop";
}
/** Running = switched on, for a known user, with enough outfits. Anything else never wears. */
export const isRotationActive = (s: RotatorState): boolean => s.enabled && s.userId > 0 && s.outfitIds.length >= MIN_ROTATION_OUTFITS;
export const nextRotationAt = (s: RotatorState): number | null => (isRotationActive(s) ? s.lastRotatedAt + s.intervalMinutes * 60_000 : null);
/** Round-robin: the outfit after the last one worn (the first when none was worn or it left the list). */
export function pickNextOutfitId(s: RotatorState): number | null {
  if (!s.outfitIds.length) return null;
  const at = s.lastOutfitId === null ? -1 : s.outfitIds.indexOf(s.lastOutfitId);
  return s.outfitIds[(at + 1) % s.outfitIds.length] ?? null;
}
/** Due when running, the interval has passed, and nobody else holds a fresh claim. */
export function isRotationDue(s: RotatorState, now: number): boolean {
  const at = nextRotationAt(s);
  return at !== null && !(now < at) && (!s.claim || !(now - s.lastRotatedAt < ROTATOR_CLAIM_STALE_MS));
}
/** How long this tab should wait before checking again, or null when nothing is running (then no timer exists at all). */
export function rotatorDelayMs(s: RotatorState, now: number, rand: number = Math.random()): number | null {
  const at = nextRotationAt(s);
  return at === null ? null : Math.min(Math.max(at - now, ROTATOR_MIN_DELAY_MS) + rand * ROTATOR_JITTER_MS, 2_147_483_647);
}
export const intervalLabel = (m: number): string => (m === 60 ? "every hour" : m === 1440 ? "every day" : m > 60 ? `every ${m / 60} hours` : `every ${m} minutes`);
/** Pick or drop one outfit; switching off automatically when fewer than the minimum are left. Never more than the maximum. */
export function toggleRotationOutfit(s: RotatorState, id: number): { outfitIds: number[]; enabled: boolean } {
  const ids = s.outfitIds.includes(id) ? s.outfitIds.filter((x) => x !== id) : [...s.outfitIds, id].slice(0, MAX_ROTATION_OUTFITS);
  return { outfitIds: ids, enabled: s.enabled && ids.length >= MIN_ROTATION_OUTFITS };
}
/** The plain-language confirm for Start: it names the interval, the outfits, the first change, and how to stop. */
export function rotatorConfirmLines(intervalMinutes: number, names: string[], now: number): string[] {
  const first = new Date(now + intervalMinutes * 60_000);
  return [
    `This will change your Roblox avatar ${intervalLabel(intervalMinutes)} (every ${intervalMinutes} minutes), wearing your chosen outfits one after another: ${names.join(", ")}.`,
    `The first change is at ${first.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Nothing changes right now.`,
    "It only runs while a Roblox tab is open and logged in as you. Stop it any time from the Outfit rotator tab or the badge on any Roblox page.",
  ];
}

// ── Outfit per game (RoGold main-1.js 127046-127177 `GameOutfitAssignments`: placeId -> {default, R6, R15} -> outfit id) ──
export const GAME_OUTFITS_KEY = "roxtra.gameOutfits";
export type GameSlot = "default" | "R6" | "R15";
export const GAME_SLOTS: GameSlot[] = ["default", "R6", "R15"];
export type GameEntry = Partial<Record<GameSlot, number>>;
export type GameOutfits = Record<string, GameEntry>;
function normEntry(e: unknown): GameEntry {
  const single = posInt(e);
  if (single) return { default: single }; // the older "one outfit id per game" form
  const out: GameEntry = {};
  if (isObj(e)) for (const s of GAME_SLOTS) { const id = posInt(e[s]); if (id) out[s] = id; }
  return out;
}
export function normalizeGameOutfits(raw: unknown): GameOutfits {
  const out: GameOutfits = {};
  if (isObj(raw)) for (const [k, v] of Object.entries(raw)) { const e = normEntry(v); if (/^[1-9]\d{0,15}$/.test(k) && Object.keys(e).length) out[k] = e; }
  return out;
}
/** Set (or with undefined clear) one slot of one game. A game with no slots left is removed. Returns a new object. */
export function setGameOutfit(map: GameOutfits, placeId: number, slot: GameSlot, outfitId: number | undefined): GameOutfits {
  if (!Number.isSafeInteger(placeId) || placeId <= 0) throw new Error(`bad place id: ${placeId}`);
  const entry = { ...normEntry(map[String(placeId)]) };
  if (outfitId === undefined) delete entry[slot];
  else if (!posInt(outfitId)) throw new Error(`bad outfit id: ${outfitId}`);
  else entry[slot] = outfitId;
  const out = { ...map };
  if (Object.keys(entry).length) out[String(placeId)] = entry; else delete out[String(placeId)];
  return out;
}
export type GameAvatarType = "R6" | "R15" | "PlayerChoice";
/** The outfit for this game: R6/R15 games prefer their own slot and fall back to the default; player-choice or unknown uses the default. */
export function resolveGameOutfit(entry: GameEntry | undefined, gameType: GameAvatarType | null): number | null {
  if (!entry) return null;
  return (gameType === "R6" || gameType === "R15" ? entry[gameType] : undefined) ?? entry.default ?? null;
}
/** A game link or a bare place id -> place id. Anything else (other sites, other paths, 0) -> null. */
export function parsePlaceId(text: string): number | null {
  const t = (text ?? "").trim();
  const m = /^\d{1,15}$/.test(t) ? t : /^https?:\/\/(?:www\.)?roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d{1,15})(?:[/?#]|$)/i.exec(t)?.[1];
  return m && Number(m) > 0 ? Number(m) : null;
}
export const placeIdFromPath = (pathname: string): number | null => { const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d{1,15})(?:\/|$)/i.exec(pathname); return m && Number(m[1]) > 0 ? Number(m[1]) : null; };
export const gameStartInfoUrl = (universeId: number): string => {
  if (!Number.isSafeInteger(universeId) || universeId <= 0) throw new Error(`bad universe id: ${universeId}`);
  return `${AV}/v1/game-start-info?universeId=${universeId}`;
};
/** avatar game-start-info: gameAvatarType "MorphToR6" | "MorphToR15" | anything else (player choice). null when unreadable. */
export function parseGameStartType(raw: unknown): GameAvatarType | null {
  if (!isObj(raw) || typeof raw.gameAvatarType !== "string") return null;
  return raw.gameAvatarType === "MorphToR6" ? "R6" : raw.gameAvatarType === "MorphToR15" ? "R15" : "PlayerChoice";
}
export const outfitNameOf = (raw: unknown): string | null => (isObj(raw) && typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : null);
