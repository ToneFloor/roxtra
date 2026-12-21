// What a press on a card does to the draft. Pure rules: the look that came back goes onto the draft of that moment, not the one of the press.
// Adapted from RoAvatar (GPL-3.0) src/react/categoryShared.ts, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { addMany, gridCaps } from "../look/plan";
import type { Rest } from "../staged/state";
import { isObj, posInt, type Look, type Meta, type Rules, type WAsset } from "../look/types";
import { normHex, readOutfitLook, UnreadableError } from "../look/read";
import { COLOR_KEYS, SCALE_KEYS } from "../look/types";

/** avatar: everything, backdrop too. outfit: everything the outfit says. look: the same, the backdrop stays. character: body parts and scales. The others: only their own kinds. */
export type SetKind = "avatar" | "outfit" | "look" | "character" | "head" | "shoes" | "animations" | "makeup" | "plain";
/** Kinds that go before the new ones come on. */
const CLEARS: Partial<Record<SetKind, readonly number[]>> = {
  character: [79, 17, 27, 29, 28, 30, 31], head: [78, 79, 76, 77, 17], shoes: [70, 71], animations: [48, 49, 50, 51, 52, 53, 54, 55, 56, 78], makeup: [88, 90, 89, 76, 77],
};
export type Draft = { assets: readonly WAsset[]; rest: Rest };
export type Put = { assets: WAsset[]; rest: Partial<Rest>; /** What did not fit, one line each. */ left: string[]; off: boolean };
export const wearsAll = (d: Draft, set: Pick<Look, "assets">): boolean => set.assets.length > 0 && set.assets.every((a) => d.assets.some((x) => x.id === a.id));

/** `background`: what the set says about the backdrop. undefined: nothing. */
export function putSet(d: Draft, set: Look, kind: SetKind, rules: Rules, background?: number): Put {
  const whole = kind === "avatar" || kind === "outfit" || kind === "look";
  if (!whole && wearsAll(d, set)) return { assets: d.assets.filter((a) => !set.assets.some((x) => x.id === a.id)), rest: {}, left: [], off: true };
  const body = { ...(set.type ? { type: set.type } : {}), ...(set.colors ? { colors: set.colors } : {}), ...(set.scales ? { scales: set.scales } : {}) };
  if (whole) return { assets: [...set.assets], rest: { ...body, ...(kind !== "look" && background !== undefined ? { background } : {}) }, left: [], off: false };
  const gone = CLEARS[kind] ?? [], base = d.assets.filter((a) => !gone.includes(a.assetType.id)), r = addMany(base, set.assets, rules, gridCaps(rules));
  // layers and places the set brings along
  const metas = new Map(set.assets.flatMap((a) => (a.meta ? [[a.id, a.meta] as const] : [])));
  return { assets: r.assets.map((a) => (metas.has(a.id) && !base.some((b) => b.id === a.id) ? { ...a, meta: metas.get(a.id)! } : a)), rest: kind === "character" && set.scales ? { scales: set.scales } : {}, left: r.errors, off: false };
}

// ── looks people publish ── their places are {x, y, z}; everywhere else it is {X, Y, Z}
const vec = (v: unknown) => { const f = (k: string) => { const n = isObj(v) ? v[k.toLowerCase()] ?? v[k] : null; return typeof n === "number" && Number.isFinite(n) ? n : null; }, X = f("X"), Y = f("Y"), Z = f("Z"); return X === null || Y === null || Z === null ? null : { X, Y, Z }; };
function metaOf(m: unknown): Meta | undefined {
  if (!isObj(m)) return undefined;
  const out: Meta = {};
  for (const k of ["position", "rotation", "scale"]) { const v = vec(m[k]); if (v) out[k] = v; }
  for (const k of ["order", "puffiness"]) if (typeof m[k] === "number") out[k] = m[k];
  if (typeof m["headShape"] === "string" && m["headShape"] !== "Invalid") out["headShape"] = m["headShape"];
  if (m["staticFacialAnimation"] === true) out["staticFacialAnimation"] = true;
  return Object.keys(out).length ? { version: 1, ...out } : undefined;
}
export type LookParts = Omit<Look, "assets"> & { name: string; parts: { id: number; type: number; name: string; meta?: Meta }[] };
/** GET look-api/v2/looks/{id}. Names of things in a bundle come from the catalog later. */
export function readLook(raw: unknown): LookParts {
  const l = isObj(raw) ? raw["look"] : null, p = isObj(l) ? l["avatarProperties"] : null;
  if (!isObj(l) || !isObj(p) || !Array.isArray(l["items"])) throw new UnreadableError("look");
  const body = readOutfitLook({ playerAvatarType: p["playerAvatarType"], assets: [], bodyColor3s: p["bodyColor3s"], scale: p["scale"] }), parts: LookParts["parts"] = [];
  const add = (x: Record<string, unknown>, name: string) => { const id = posInt(x["id"]), type = posInt(x["assetType"]), meta = metaOf(x["meta"]); if (!id || !type) throw new UnreadableError("look"); if (!parts.some((q) => q.id === id)) parts.push({ id, type, name, ...(meta ? { meta } : {}) }); };
  for (const x of l["items"]) {
    if (!isObj(x)) throw new UnreadableError("look");
    const name = typeof x["name"] === "string" ? x["name"].slice(0, 200) : "";
    if (x["itemType"] === "Bundle") for (const a of Array.isArray(x["assetsInBundle"]) ? x["assetsInBundle"].filter(isObj) : []) { if (a["isIncluded"] === true) add(a, ""); }
    else add(x, name);
  }
  return { type: body.type, colors: body.colors, scales: body.scales, name: typeof l["name"] === "string" ? l["name"].slice(0, 200) : "Look", parts };
}
/** v4 answers for an avatar or an outfit: the backdrop. null: it can't be told. 0: none. */
export function readBackground(raw: unknown): number | null {
  const c = isObj(raw) ? raw["avatarConfigurations"] ?? raw["outfitConfigurations"] : null, b = isObj(c) ? c["background"] : undefined;
  if (!isObj(c) || b === undefined) return null;
  if (b === null) return 0;
  const a = isObj(b) ? b["backgroundAsset"] : undefined;
  if (a === null) return 0;
  return isObj(a) ? posInt(a["id"]) ?? (a["id"] === 0 ? 0 : null) : null;
}

// ── body ──
/** Roblox works depth out from the width. */
export const depthOf = (width: number): number => Math.round((1 - (1 - width) / 2) * 1000) / 1000;
export const oneColor = (hex: string): Look["colors"] => { const c = normHex(hex); return c ? Object.fromEntries(COLOR_KEYS.map((k) => [k, c])) as NonNullable<Look["colors"]> : null; };
export const sameScales = (a: Look["scales"], b: Look["scales"]): boolean => !!a && !!b && SCALE_KEYS.every((k) => a[k] === b[k]);
export const HEAD_SHAPES: readonly string[] = ["RobloxClassic", "Blockhead", "Cheeks", "Chiseled", "CoolThing", "EraserHead", "FatHead", "FlatTop", "GoldenKorbloxGeneral", "GoldenMrRobot", "KnightOfChivalry", "KnightOfCourage", "ManHead", "MercilessNinja", "Narrow", "Paragon", "Peabrain", "Perfection", "Roll", "Roundy", "RoxBox", "TheEngineer", "Trim", "WomanHead"];
/** null: back to the head's own shape. */
export const withShape = (assets: readonly WAsset[], shape: string | null): WAsset[] => assets.map((a) => {
  if (a.assetType.id !== 79) return a;
  const { headShape: _old, ...meta } = a.meta ?? {};
  return { ...a, meta: { version: 1, ...meta, ...(shape ? { headShape: shape } : {}) } };
});
